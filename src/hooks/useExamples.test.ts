import { afterEach, describe, expect, it, vi } from "vitest";
import {
  exampleUrlResolver,
  loadExamples,
  resolveExamples,
  type Example,
} from "./useExamples";

vi.mock("../utils/metrics", () => ({ track: vi.fn() }));

const DOC = "https://andeplane.github.io/atomify/?examplesUrl=x";
const RAW =
  "https://raw.githubusercontent.com/someone/my-examples/main/examples.json";

function example(overrides: Partial<Example> = {}): Example {
  return {
    id: "msd",
    title: "MSD",
    description: "",
    imageUrl: "msd/msd.png",
    inputScript: "msd.in",
    analysisScript: "msd.ipynb",
    files: [
      { fileName: "msd.in", url: "msd/msd.in" },
      { fileName: "msd.ipynb", url: "msd/msd.ipynb" },
    ],
    ...overrides,
  };
}

describe("exampleUrlResolver", () => {
  it("resolves against the examples.json folder when baseUrl is missing", () => {
    const resolve = exampleUrlResolver(RAW, undefined, DOC);
    expect(resolve("msd/msd.in")).toBe(
      "https://raw.githubusercontent.com/someone/my-examples/main/msd/msd.in",
    );
  });

  it("keeps an absolute baseUrl working (with or without trailing slash)", () => {
    for (const baseUrl of ["https://cdn.test/a", "https://cdn.test/a/"]) {
      const resolve = exampleUrlResolver(RAW, baseUrl, DOC);
      expect(resolve("msd/msd.in")).toBe("https://cdn.test/a/msd/msd.in");
    }
  });

  it("resolves the bundled relative baseUrl against the app", () => {
    const resolve = exampleUrlResolver(
      "examples/examples.json",
      "examples",
      DOC,
    );
    expect(resolve("diffusion/x.in")).toBe(
      "https://andeplane.github.io/atomify/examples/diffusion/x.in",
    );
  });

  it("leaves absolute file URLs alone", () => {
    const resolve = exampleUrlResolver(RAW, undefined, DOC);
    expect(resolve("https://other.test/f.in")).toBe("https://other.test/f.in");
  });
});

describe("resolveExamples", () => {
  it("keeps an analysisScript that is a listed file as a plain name", () => {
    const [resolved] = resolveExamples(
      { examples: [example()] },
      { examplesUrl: RAW, documentUrl: DOC },
    );
    expect(resolved.analysisScript).toBe("msd.ipynb");
    expect(resolved.files[1].url).toBe(
      "https://raw.githubusercontent.com/someone/my-examples/main/msd/msd.ipynb",
    );
    expect(resolved.imageUrl).toBe(
      "https://raw.githubusercontent.com/someone/my-examples/main/msd/msd.png",
    );
  });

  it("resolves an analysisScript that is not among the files", () => {
    const [resolved] = resolveExamples(
      {
        examples: [example({ analysisScript: "msd/other.ipynb", files: [] })],
      },
      { examplesUrl: RAW, documentUrl: DOC },
    );
    expect(resolved.analysisScript).toBe(
      "https://raw.githubusercontent.com/someone/my-examples/main/msd/other.ipynb",
    );
  });

  it("does not mutate the input", () => {
    const input = example();
    resolveExamples(
      { examples: [input] },
      { examplesUrl: RAW, documentUrl: DOC },
    );
    expect(input.files[0].url).toBe("msd/msd.in");
  });
});

describe("loading example libraries", () => {
  const bundled = "examples/examples.json";

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function retryWithDefaults() {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ title: "Bundled" })),
      );
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("window", { location: { href: DOC } });
    return fetch;
  }

  it("falls back to the bundled examples and explains a failing custom library", async () => {
    const fetch = retryWithDefaults();
    const result = await loadExamples(RAW);
    expect(result.title).toBe("Bundled");
    expect(result.loading).toBe(false);
    expect(result.error).toContain(RAW);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([RAW, bundled]);
  });

  it("retries the default library without a custom library warning", async () => {
    const fetch = retryWithDefaults();
    const result = await loadExamples(bundled);
    expect(result.error).toBeUndefined();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([bundled, bundled]);
  });

  it("propagates the final failure when both requests fail", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockRejectedValueOnce(new Error("custom"))
        .mockRejectedValueOnce(new Error("bundled unavailable")),
    );
    await expect(loadExamples(RAW)).rejects.toThrow("bundled unavailable");
  });
});
