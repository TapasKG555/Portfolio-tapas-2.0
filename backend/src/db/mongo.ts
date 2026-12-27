import { GridFSBucket, MongoClient, type Db } from 'mongodb';

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  var _mongoIndexesReady: Promise<void> | undefined;
}

export function isMongoEnabled(): boolean {
  return Boolean(process.env['MONGODB_URI']?.trim());
}

export function getMongoDbName(): string {
  return process.env['MONGODB_DB_NAME']?.trim() || 'tapas_portfolio';
}

function safeEncodeComponent(value: string): string {
  try {
    return encodeURIComponent(decodeURIComponent(value));
  } catch {
    return encodeURIComponent(value);
  }
}

export function normalizeMongoUri(raw: string): string {
  let cleaned = raw.trim();

  // Strip accidental MONGODB_URI= prefix if pasted into a secret field
  if (/^MONGODB_URI\s*=/i.test(cleaned)) {
    cleaned = cleaned.replace(/^MONGODB_URI\s*=\s*/i, '').trim();
  }

  // Strip matching surrounding quotes
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  const schemeMatch = cleaned.match(/^(mongodb(?:\+srv)?:\/\/)([\s\S]*)$/i);
  if (!schemeMatch) {
    throw new Error(
      'Invalid MONGODB_URI format. Connection string must start with "mongodb+srv://" or "mongodb://".',
    );
  }

  const scheme = schemeMatch[1].toLowerCase();
  const remainder = schemeMatch[2];

  // Separate authority (user:pass@host) from optional /path?query
  const slashIdx = remainder.indexOf('/');
  const queryIdx = remainder.indexOf('?');
  let splitIdx = remainder.length;
  if (slashIdx !== -1 && slashIdx < splitIdx) splitIdx = slashIdx;
  if (queryIdx !== -1 && queryIdx < splitIdx) splitIdx = queryIdx;

  const authority = remainder.slice(0, splitIdx);
  const tail = remainder.slice(splitIdx);

  const lastAtIdx = authority.lastIndexOf('@');
  if (lastAtIdx === -1) {
    return `${scheme}${authority}${tail}`;
  }

  const userInfo = authority.slice(0, lastAtIdx);
  const host = authority.slice(lastAtIdx + 1).trim();
  if (!host) {
    throw new Error('Invalid MONGODB_URI format. Missing MongoDB host after "@".');
  }

  const firstColonIdx = userInfo.indexOf(':');
  if (firstColonIdx === -1) {
    return `${scheme}${safeEncodeComponent(userInfo)}@${host}${tail}`;
  }

  const username = userInfo.slice(0, firstColonIdx);
  const password = userInfo.slice(firstColonIdx + 1);
  if (
    (password.startsWith('<') && password.endsWith('>')) ||
    (username.startsWith('<') && username.endsWith('>'))
  ) {
    console.warn(
      'MongoDB URI warning: credentials appear wrapped in "<...>" placeholder brackets. Remove the brackets in MONGODB_URI.',
    );
  }
  return `${scheme}${safeEncodeComponent(username)}:${safeEncodeComponent(password)}@${host}${tail}`;
}

export async function getMongoClient(): Promise<MongoClient> {
  const rawUri = process.env['MONGODB_URI']?.trim();
  if (!rawUri) {
    throw new Error('MONGODB_URI is not configured in environment variables.');
  }

  if (!global._mongoClientPromise) {
    let client: MongoClient;
    try {
      const uri = normalizeMongoUri(rawUri);
      client = new MongoClient(uri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10000,
      });
    } catch (err) {
      console.error(
        'MongoDB URI configuration error:',
        err instanceof Error ? err.message : 'Invalid connection string',
      );
      throw new Error(
        'Invalid MONGODB_URI connection string. Verify it starts with mongodb+srv:// and contains no unescaped spaces or invalid characters.',
        { cause: err },
      );
    }

    global._mongoClientPromise = client.connect().catch((err) => {
      global._mongoClientPromise = undefined;
      const errMsg = err instanceof Error ? err.message : 'Unknown error';
      console.error('MongoDB Atlas connection failed:', errMsg);
      const isBadAuth = /bad auth|authentication failed/i.test(errMsg);
      throw new Error(
        isBadAuth
          ? 'MongoDB Atlas rejected the username or password in MONGODB_URI. Reset the Database User password in Atlas (Database Access), confirm Read/Write permissions, and update MONGODB_URI in Settings → Secrets (or root .env).'
          : 'Unable to connect to MongoDB Atlas. Check your MONGODB_URI credentials and Network Access allowlist.',
        { cause: err },
      );
    });
  }

  return global._mongoClientPromise;
}

export async function getMongoDb(): Promise<Db> {
  const client = await getMongoClient();
  const db = client.db(getMongoDbName());

  if (!global._mongoIndexesReady) {
    global._mongoIndexesReady = (async () => {
      try {
        await Promise.all([
          db.collection('admin_profiles').createIndex({ uid: 1 }, { unique: true }),
          db.collection('admin_profiles').createIndex({ email: 1 }, { unique: true }),
          db.collection('site_settings').createIndex({ settingKey: 1 }, { unique: true }),
          db.collection('portfolio_projects').createIndex({ slug: 1 }, { unique: true }),
          db.collection('portfolio_documents').createIndex({ status: 1 }),
          db.collection('portfolio_documents').createIndex({ category: 1 }),
          db.collection('portfolio_documents').createIndex({ publishedAt: -1 }),
          db.collection('contact_messages').createIndex({ createdAt: -1 }),
        ]);
      } catch (err) {
        global._mongoIndexesReady = undefined;
        console.error('Failed to ensure MongoDB indexes:', err instanceof Error ? err.message : err);
      }
    })();
  }

  await global._mongoIndexesReady;
  return db;
}

export async function getMongoBucket(): Promise<GridFSBucket> {
  const db = await getMongoDb();
  return new GridFSBucket(db, { bucketName: 'stored_files' });
}
