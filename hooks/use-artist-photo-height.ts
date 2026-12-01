import { useWindowDimensions } from "react-native";

// A Pro Max iPhone's width, so a phone's photo stays square or close to it. A
// wider window, such as an iPad's, crops it to a banner rather than pushing
// the name and Play row below the fold.
const MAX_HEIGHT = 440;

export function useArtistPhotoHeight() {
  return Math.min(useWindowDimensions().width, MAX_HEIGHT);
}
