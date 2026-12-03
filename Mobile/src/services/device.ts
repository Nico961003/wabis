import { Directory, Filesystem } from "@capacitor/filesystem";
import { Network } from "@capacitor/network";
import { Share } from "@capacitor/share";
import { bytesToBase64 } from "../data/files";

export async function isOnline(): Promise<boolean> {
  try {
    return (await Network.getStatus()).connected;
  } catch {
    return navigator.onLine;
  }
}

export function watchOnline(listener: (online: boolean) => void): () => void {
  const handle = Network.addListener("networkStatusChange", (status) => listener(status.connected));
  return () => void handle.then((entry) => entry.remove());
}

export async function shareFile(bytes: Uint8Array, fileName: string, title: string): Promise<void> {
  const { uri } = await Filesystem.writeFile({
    path: fileName,
    data: bytesToBase64(bytes),
    directory: Directory.Cache,
  });
  await Share.share({ title, dialogTitle: title, url: uri });
}
