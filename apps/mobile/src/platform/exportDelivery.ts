import { Directory, File } from "expo-file-system";
import { Platform, Share } from "react-native";

/**
 * Platform adapter for handing the finished backup file to the user.
 *
 * It lives in src/platform (ARCHITECTURE §10): the data layer builds the file,
 * this module is the only place that talks to the OS picker / share sheet.
 *
 * The app never decides a final storage path itself:
 * - Android: the system folder picker (SAF) returns a tree URI and the file is
 *   copied into it. Scoped storage forbids writing to the public Downloads
 *   folder from the app's own account, and expo-sharing is not part of the
 *   installed native build, so SAF is the only zero-dependency way to put a
 *   real file where the user can reach it.
 * - iOS: the system share sheet ("Save to Files") gets the file URL.
 */
export type ExportDelivery =
  { readonly kind: "saved"; readonly displayPath: string } | { readonly kind: "cancelled" };

export type ExportDeliveryFailure = "unsupported" | "picker" | "copy" | "share";

export class ExportDeliveryError extends Error {
  readonly kind: ExportDeliveryFailure;

  constructor(kind: ExportDeliveryFailure, message: string) {
    super(message);
    this.name = "ExportDeliveryError";
    this.kind = kind;
  }
}

/** Ask the OS where the backup should go and put the file there. */
export async function deliverExportFile(
  localUri: string,
  fileName: string,
): Promise<ExportDelivery> {
  if (Platform.OS === "android") {
    return deliverAndroid(localUri, fileName);
  }
  if (Platform.OS === "ios") {
    return deliverIos(localUri, fileName);
  }
  throw new ExportDeliveryError("unsupported", "deliverExportFile: unsupported platform");
}

async function deliverAndroid(localUri: string, fileName: string): Promise<ExportDelivery> {
  let directory: Directory;
  try {
    // Android's system folder picker (ACTION_OPEN_DOCUMENT_TREE); the grant is
    // persistable, so the chosen folder keeps working across launches.
    directory = await Directory.pickDirectoryAsync();
  } catch (cause) {
    if (isPickerCancelled(cause)) {
      return { kind: "cancelled" };
    }
    throw new ExportDeliveryError("picker", messageOf(cause));
  }

  try {
    // Copying into the directory lets the native layer create the child and
    // stream into it; a same-named file from an earlier export is replaced.
    await new File(localUri).copy(directory, { overwrite: true });
  } catch (cause) {
    // A copy that dies halfway must not leave a partial file in the user's folder.
    removeInDirectory(directory, fileName);
    throw new ExportDeliveryError("copy", messageOf(cause));
  }

  return { kind: "saved", displayPath: joinDisplayPath(directory.uri, fileName) };
}

async function deliverIos(localUri: string, fileName: string): Promise<ExportDelivery> {
  try {
    const result = await Share.share({ url: localUri }, { subject: fileName });
    if (result.action === Share.dismissedAction) {
      return { kind: "cancelled" };
    }
    return { kind: "saved", displayPath: fileName };
  } catch (cause) {
    throw new ExportDeliveryError("share", messageOf(cause));
  }
}

/** The picker rejects with a plain "cancelled by the user" coded error. */
function isPickerCancelled(cause: unknown): boolean {
  return /cancel/i.test(messageOf(cause));
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/** Best effort: a failed cleanup must not mask the delivery error. */
function removeInDirectory(directory: Directory, fileName: string): void {
  try {
    for (const entry of directory.list()) {
      if (entry instanceof File && entry.name === fileName) {
        entry.delete();
      }
    }
  } catch {
    // The folder may be unreadable again; nothing else can be done here.
  }
}

/**
 * Human-readable "folder/file" for the toast, e.g. "Download/Collector-....json".
 * SAF tree URIs carry the folder as their last encoded segment
 * (`primary:Download`); no path is ever constructed from this, it is display only.
 */
export function joinDisplayPath(directoryUri: string, fileName: string): string {
  const folder = folderNameOf(directoryUri);
  return folder.length === 0 ? fileName : folder + "/" + fileName;
}

function folderNameOf(directoryUri: string): string {
  const segment =
    directoryUri
      .split("/")
      .filter((part) => part.length > 0)
      .pop() ?? "";
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    decoded = segment;
  }
  const withoutVolume = decoded.startsWith("primary:") ? decoded.slice("primary:".length) : decoded;
  return withoutVolume.replace(/\/+$/, "");
}
