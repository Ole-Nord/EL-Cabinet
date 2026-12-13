// Thin Google Drive v3 REST client. Only what the drive adapter needs, behind
// an interface so tests run against an in-memory fake.

export interface DriveFile {
  id: string;
  name: string;
  /** Drive's monotonically increasing file version; changes on every edit. */
  version: string;
  modifiedTime?: string;
  appProperties?: Record<string, string>;
}

export interface DriveApi {
  /** Oldest non-trashed folder with this name under `parentId` ('root' = My Drive). */
  findFolder(name: string, parentId: string): Promise<string | null>;
  createFolder(name: string, parentId: string): Promise<string>;
  /** Non-trashed files directly under `parentId`. */
  listFiles(parentId: string): Promise<DriveFile[]>;
  getFile(id: string): Promise<DriveFile>;
  readJson(id: string): Promise<unknown>;
  createJson(parentId: string, name: string, data: unknown, appProperties?: Record<string, string>): Promise<DriveFile>;
  updateJson(id: string, data: unknown, name?: string, appProperties?: Record<string, string>): Promise<DriveFile>;
  trash(id: string): Promise<void>;
}

/** The access token is missing or expired: the user has to sign in again. */
export class AuthRequiredError extends Error {
  constructor() {
    super('Google sign-in required');
  }
}

export class DriveHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(`Drive API ${status}: ${message}`);
  }
}

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const FILE_FIELDS = 'id,name,version,modifiedTime,appProperties';

const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export class HttpDriveApi implements DriveApi {
  /** `getToken` returns a valid access token or throws AuthRequiredError. */
  constructor(
    private getToken: () => Promise<string>,
    private onUnauthorized: () => void = () => {},
  ) {}

  private async request(url: string, init: RequestInit = {}): Promise<Response> {
    const token = await this.getToken();
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(url, { ...init, headers });
    if (res.status === 401) {
      this.onUnauthorized();
      throw new AuthRequiredError();
    }
    if (!res.ok) throw new DriveHttpError(res.status, await res.text());
    return res;
  }

  private async json<T>(url: string, init?: RequestInit): Promise<T> {
    return (await (await this.request(url, init)).json()) as T;
  }

  async findFolder(name: string, parentId: string): Promise<string | null> {
    const query = `name='${q(name)}' and mimeType='${FOLDER_MIME}' and '${q(parentId)}' in parents and trashed=false`;
    const params = new URLSearchParams({ q: query, fields: 'files(id)', orderBy: 'createdTime', spaces: 'drive' });
    const res = await this.json<{ files: { id: string }[] }>(`${API}/files?${params}`);
    return res.files[0]?.id ?? null;
  }

  async createFolder(name: string, parentId: string): Promise<string> {
    const res = await this.json<{ id: string }>(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] }),
    });
    return res.id;
  }

  async listFiles(parentId: string): Promise<DriveFile[]> {
    const out: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        q: `'${q(parentId)}' in parents and trashed=false`,
        fields: `nextPageToken,files(${FILE_FIELDS})`,
        pageSize: '1000',
        spaces: 'drive',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const res = await this.json<{ files: DriveFile[]; nextPageToken?: string }>(`${API}/files?${params}`);
      out.push(...res.files);
      pageToken = res.nextPageToken;
    } while (pageToken);
    return out;
  }

  getFile(id: string): Promise<DriveFile> {
    return this.json<DriveFile>(`${API}/files/${encodeURIComponent(id)}?fields=${FILE_FIELDS}`);
  }

  readJson(id: string): Promise<unknown> {
    return this.json<unknown>(`${API}/files/${encodeURIComponent(id)}?alt=media`);
  }

  private multipart(metadata: object, data: unknown): { body: string; contentType: string } {
    const boundary = `pd-${Math.random().toString(36).slice(2)}`;
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(data, null, 1)}\r\n` +
      `--${boundary}--`;
    return { body, contentType: `multipart/related; boundary=${boundary}` };
  }

  createJson(parentId: string, name: string, data: unknown, appProperties?: Record<string, string>): Promise<DriveFile> {
    const { body, contentType } = this.multipart(
      { name, parents: [parentId], mimeType: 'application/json', ...(appProperties ? { appProperties } : {}) },
      data,
    );
    return this.json<DriveFile>(`${UPLOAD}/files?uploadType=multipart&fields=${FILE_FIELDS}`, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body,
    });
  }

  updateJson(id: string, data: unknown, name?: string, appProperties?: Record<string, string>): Promise<DriveFile> {
    const { body, contentType } = this.multipart({ ...(name ? { name } : {}), ...(appProperties ? { appProperties } : {}) }, data);
    return this.json<DriveFile>(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=multipart&fields=${FILE_FIELDS}`, {
      method: 'PATCH',
      headers: { 'Content-Type': contentType },
      body,
    });
  }

  async trash(id: string): Promise<void> {
    await this.request(`${API}/files/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
  }
}
