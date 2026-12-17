import { describe, expect, it } from "vitest";
import {
  modifierAxisLabels as labels,
  parseUnitStyle,
  UNIT_SYSTEMS,
} from "./units";

describe("LAMMPS axis units", () => {
  it("recognizes runtime setup output without interpreting script text", () => {
    expect(parseUnitStyle("  Unit style    : metal")).toBe("metal");
    expect(parseUnitStyle("units real")).toBeUndefined();
    expect(parseUnitStyle("Unit style : unknown")).toBeUndefined();
  });
  it("distinguishes pressure and time in real, metal, and reduced units", () => {
    expect(
      labels(
        {
          category: "compute",
          style: "pressure",
          xLabel: "Time",
          yLabel: "Pressure",
        },
        "real",
      ),
    ).toEqual({
      xLabel: "Time (fs)",
      yLabel: "Pressure (atm)",
    });
    expect(
      labels(
        {
          category: "compute",
          style: "pressure",
          xLabel: "Time",
          yLabel: "Pressure",
        },
        "metal",
      ),
    ).toEqual({
      xLabel: "Time (ps)",
      yLabel: "Pressure (bar)",
    });
    expect(
      labels(
        { category: "compute", style: "temp", xLabel: "Time", yLabel: "Value" },
        "lj",
      ).yLabel,
    ).toBe("Temperature (reduced LJ)");
  });
  it("uses distance for RDF and squared dimensions for correlation plots", () => {
    expect(
      labels(
        { category: "compute", style: "rdf", xLabel: "r", yLabel: "RDF" },
        "si",
      ),
    ).toEqual({
      xLabel: "r (m)",
      yLabel: "RDF (dimensionless)",
    });
    expect(
      labels(
        { category: "compute", style: "msd", xLabel: "Time", yLabel: "MSD" },
        "nano",
      ).yLabel,
    ).toBe("Mean square displacement (nm²)");
    expect(
      labels(
        { category: "compute", style: "vacf", xLabel: "Time", yLabel: "VACF" },
        "electron",
      ).yLabel,
    ).toBe("VACF ((Bohr/atomic time unit)²)");
  });
  it("uses available frame labels and falls back to each descriptor independently", () => {
    const info = {
      category: "compute",
      style: "rdf",
      xLabel: "r",
      yLabel: "g(r)",
    };
    expect(labels(info, "metal", { xLabel: "distance" })).toEqual({
      xLabel: "distance (Å)",
      yLabel: "g(r) (dimensionless)",
    });
    expect(labels(info, "si", { yLabel: "" })).toEqual({
      xLabel: "r (m)",
      yLabel: " (dimensionless)",
    });
    expect(labels(info, "si", null)).toEqual(labels(info, "si"));
  });
  it("does not invent dimensions for user expressions or unavailable metadata", () => {
    expect(
      labels(
        {
          category: "variable",
          style: "equal",
          xLabel: "Time",
          yLabel: "Value",
        },
        "real",
      ).yLabel,
    ).toContain("user-defined units");
    expect(
      labels(
        {
          category: "compute",
          style: "custom",
          xLabel: "Time",
          yLabel: "Value",
        },
        "real",
      ).yLabel,
    ).toContain("compute-defined units");
    expect(
      labels({
        category: "compute",
        style: "temp",
        xLabel: "Time",
        yLabel: "Value",
      }).yLabel,
    ).toBe("Temperature (simulation units)");
    expect(Object.keys(UNIT_SYSTEMS)).toHaveLength(8);
  });
});
