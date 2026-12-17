import { Fonts } from "@/constants/theme";

describe("Fonts", () => {
  it("exports system-font weight styles", () => {
    expect(Fonts.regular).toEqual({ fontWeight: "400" });
    expect(Fonts.medium).toEqual({ fontWeight: "500" });
    expect(Fonts.semiBold).toEqual({ fontWeight: "600" });
    expect(Fonts.bold).toEqual({ fontWeight: "700" });
  });
});
