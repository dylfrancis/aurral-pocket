export type SearchFieldProps = {
  placeholder: string;
  onChangeText: (text: string) => void;
  /** The keyboard's Search key. Android's bar has none. */
  onSubmit?: () => void;
  /** iOS shows Cancel while the field is in use, unless this is false. */
  showsCancelButton?: boolean;
};
