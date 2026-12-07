/* Apps Script's DriveApp, as Supabase Storage. Only one Drive use exists in Sellora: ListingImages.gs limgFolder_ /
 * limgUpload_ — a folder shared "anyone with the link", one file per uploaded picture, whose link Amazon then fetches.
 *
 * Here: the public bucket STORAGE_BUCKET (default "listing-images", made by migration 0002). createFile(name, blob) stores
 * the bytes and answers { id, url } — url is the public address Amazon can fetch, as Drive's link was. A name is never
 * overwritten: a file with the same name gets its own id, as Drive allows two files with one name. */
import { randomUUID } from 'node:crypto';
import type { Db } from '../db/supabase.ts';
import type { Blob } from './utilities.ts';

export interface StoredFile { id: string; name: string; url: string; contentType: string; size: number }

export interface FileStore {
  createFile(blob: Blob, folder?: string): Promise<StoredFile>;
}

const safeName = (n: string) => (n || 'file').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);

export class MemoryFileStore implements FileStore {
  readonly files = new Map<string, { file: StoredFile; bytes: Buffer }>();
  async createFile(blob: Blob, folder = ''): Promise<StoredFile> {
    const id = (folder ? folder + '/' : '') + randomUUID() + '/' + safeName(blob.getName());
    const file = { id, name: blob.getName(), url: 'memory://files/' + id, contentType: blob.getContentType(), size: blob.getBytes().length };
    this.files.set(id, { file, bytes: blob.getBytes() });
    return file;
  }
}

export class SupabaseFileStore implements FileStore {
  private readonly db: Db;
  private readonly bucket: string;
  constructor(db: Db, bucket: string) { this.db = db; this.bucket = bucket; }
  async createFile(blob: Blob, folder = ''): Promise<StoredFile> {
    const id = (folder ? folder + '/' : '') + randomUUID() + '/' + safeName(blob.getName());
    const b = this.db.storage.from(this.bucket);
    const { error } = await b.upload(id, blob.getBytes(), { contentType: blob.getContentType(), upsert: false });
    if (error) throw new Error('Storage upload: ' + error.message);
    return { id, name: blob.getName(), url: b.getPublicUrl(id).data.publicUrl, contentType: blob.getContentType(), size: blob.getBytes().length };
  }
}
