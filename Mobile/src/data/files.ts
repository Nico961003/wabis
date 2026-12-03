import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";

export interface FileStore {
  write(path: string, data: Uint8Array): Promise<void>;
  read(path: string): Promise<Uint8Array>;
  remove(path: string): Promise<void>;
  removeAll(): Promise<void>;
  list(): Promise<string[]>;
  url(path: string): string;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

const ROOT = "uploads";

async function listRecursive(folder: string): Promise<string[]> {
  const entries = await Filesystem.readdir({ path: `${ROOT}/${folder}`.replace(/\/$/, ""), directory: Directory.Data });
  const nested = await Promise.all(
    entries.files.map((entry) =>
      entry.type === "directory" ? listRecursive(`${folder}${entry.name}/`) : [`${folder}${entry.name}`],
    ),
  );
  return nested.flat();
}

export async function createCapacitorFileStore(): Promise<FileStore> {
  await Filesystem.mkdir({ path: ROOT, directory: Directory.Data, recursive: true }).catch(() => undefined);
  const { uri } = await Filesystem.getUri({ path: ROOT, directory: Directory.Data });
  return {
    async write(path, data) {
      await Filesystem.writeFile({
        path: `${ROOT}/${path}`,
        data: bytesToBase64(data),
        directory: Directory.Data,
        recursive: true,
      });
    },
    async read(path) {
      const { data } = await Filesystem.readFile({ path: `${ROOT}/${path}`, directory: Directory.Data });
      return typeof data === "string" ? base64ToBytes(data) : new Uint8Array(await data.arrayBuffer());
    },
    async remove(path) {
      await Filesystem.deleteFile({ path: `${ROOT}/${path}`, directory: Directory.Data }).catch(() => undefined);
    },
    async removeAll() {
      await Filesystem.rmdir({ path: ROOT, directory: Directory.Data, recursive: true }).catch(() => undefined);
      await Filesystem.mkdir({ path: ROOT, directory: Directory.Data, recursive: true });
    },
    list: () => listRecursive("").catch(() => []),
    url: (path) => Capacitor.convertFileSrc(`${uri}/${path}`),
  };
}
