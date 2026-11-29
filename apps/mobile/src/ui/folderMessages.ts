import { FolderNameError } from "../data/folderRepo";
import { TagNameError } from "../data/tagRepo";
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

/**
 * Same shape for a tag name rejection: the tag page can rename from more places
 * now that its own list page offers the action (owner, 2026-11-29).
 */
export function tagNameErrorText(cause: unknown): string {
  if (cause instanceof TagNameError) {
    switch (cause.code) {
      case "empty":
        return t.tags.nameErrorEmpty;
      case "too_long":
        return t.tags.nameErrorTooLong;
      case "duplicate":
        return t.tags.nameErrorDuplicate;
      case "not_found":
        return t.tags.nameErrorNotFound;
    }
  }
  return t.folders.nameErrorUnknown;
}
