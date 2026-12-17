jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

import { render, fireEvent } from "@testing-library/react-native";
import { Input } from "@/components/ui/Input";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { Fonts, Radius } from "@/constants/theme";
import { Colors } from "@/test-support/colors";

const mockUseColorScheme = useColorScheme as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockUseColorScheme.mockReturnValue("dark");
});

describe("Input", () => {
  it("renders with placeholder", async () => {
    const { getByPlaceholderText } = await render(
      <Input placeholder="Email" />,
    );
    expect(getByPlaceholderText("Email")).toBeTruthy();
  });

  it("applies theme colors", async () => {
    const { getByPlaceholderText } = await render(<Input placeholder="Test" />);
    const el = getByPlaceholderText("Test");
    const flatStyle = Object.assign(
      {},
      ...el.props.style.flat(Infinity).filter(Boolean),
    );
    expect(flatStyle.backgroundColor).toBe(Colors.dark.inputBackground);
    expect(flatStyle.color).toBe(Colors.dark.inputText);
    expect(flatStyle).toMatchObject(Fonts.regular);
    // Borderless filled field per the style guide
    expect(flatStyle.borderWidth).toBeUndefined();
  });

  it("applies light theme colors", async () => {
    mockUseColorScheme.mockReturnValue("light");
    const { getByPlaceholderText } = await render(<Input placeholder="Test" />);
    const el = getByPlaceholderText("Test");
    const flatStyle = Object.assign(
      {},
      ...el.props.style.flat(Infinity).filter(Boolean),
    );
    expect(flatStyle.backgroundColor).toBe(Colors.light.inputBackground);
  });

  it("fires onChangeText", async () => {
    const onChange = jest.fn();
    const { getByPlaceholderText } = await render(
      <Input placeholder="Type" onChangeText={onChange} />,
    );
    await fireEvent.changeText(getByPlaceholderText("Type"), "hello");
    expect(onChange).toHaveBeenCalledWith("hello");
  });

  it("defaults autoCapitalize to none", async () => {
    const { getByPlaceholderText } = await render(<Input placeholder="X" />);
    expect(getByPlaceholderText("X").props.autoCapitalize).toBe("none");
  });

  it("defaults autoCorrect to false", async () => {
    const { getByPlaceholderText } = await render(<Input placeholder="X" />);
    expect(getByPlaceholderText("X").props.autoCorrect).toBe(false);
  });

  it("allows overriding autoCapitalize", async () => {
    const { getByPlaceholderText } = await render(
      <Input placeholder="Name" autoCapitalize="words" />,
    );
    expect(getByPlaceholderText("Name").props.autoCapitalize).toBe("words");
  });

  it("respects editable prop", async () => {
    const { getByPlaceholderText } = await render(
      <Input placeholder="Locked" editable={false} />,
    );
    expect(getByPlaceholderText("Locked").props.editable).toBe(false);
  });

  it("allows style overrides", async () => {
    const { getByPlaceholderText } = await render(
      <Input placeholder="Custom" style={{ marginBottom: 20 }} />,
    );
    const el = getByPlaceholderText("Custom");
    const flatStyle = Object.assign(
      {},
      ...el.props.style.flat(Infinity).filter(Boolean),
    );
    expect(flatStyle.marginBottom).toBe(20);
  });

  it("exports inputBaseStyle and inputThemedStyle for composition", () => {
    const {
      inputBaseStyle,
      inputThemedStyle,
    } = require("@/components/ui/Input");
    expect(inputBaseStyle).toBeDefined();
    expect(inputBaseStyle.borderRadius).toBe(Radius.compact);
    const themed = inputThemedStyle(Colors.dark);
    expect(themed.backgroundColor).toBe(Colors.dark.inputBackground);
    expect(themed).toMatchObject(Fonts.regular);
  });
});
