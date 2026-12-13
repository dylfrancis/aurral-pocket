import { Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { IS_IOS } from "@/constants/platform";
import { notifyDone, notifyError } from "@/lib/feedback";

/**
 * iOS takes the link as a URL, which gives a page preview. Android shares
 * text, so the link goes as the message. A failure shows a toast.
 */
export async function shareLinkUrl(url: string, title: string): Promise<void> {
  try {
    await Share.share(IS_IOS ? { url } : { message: url, title }, {
      subject: title,
      dialogTitle: title,
    });
  } catch (error) {
    notifyError("Couldn't open sharing", error);
  }
}

export async function copyLinkUrl(url: string): Promise<void> {
  try {
    await Clipboard.setStringAsync(url);
    notifyDone("Link copied");
  } catch (error) {
    notifyError("Couldn't copy the link", error);
  }
}
