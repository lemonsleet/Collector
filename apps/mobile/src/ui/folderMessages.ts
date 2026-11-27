import { FolderNameError } from "../data/folderRepo";
import { t } from "../i18n/copy";

/**
 * One place that turns a folder-name rejection into a display line. Both the
 * create/rename dialog and the picker's inline create form use it, so a new
 * validation code can never surface as an English developer message.
 */
export function folderNameErrorText(cause: unknown): string {
  if (cause instanceof FolderNameError) {
    switch (cause.code) {
      case "empty":
        return t.folders.nameErrorEmpty;
      case "too_long":
        return t.folders.nameErrorTooLong;
      case "duplicate":
        return t.folders.nameErrorDuplicate;
    }
  }
  return t.folders.nameErrorUnknown;
}
