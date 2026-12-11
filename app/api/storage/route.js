import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const runtime = "nodejs";

const ADMIN_EMAIL = "djibyndiaye742@gmail.com";
const MAX_FILE_SIZE = 100 * 1024 * 1024;
const APP_ORIGIN = "https://dn-med-study.vercel.app";

const FORMATS = {
  pdf: "application/pdf",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
};

function jsonError(message, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function getSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error("Configuration Supabase manquante.");
  }

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
}

function getB2Client() {
  const endpoint = process.env.B2_ENDPOINT;
  const region = process.env.B2_REGION;
  const keyId = process.env.B2_KEY_ID;
  const applicationKey = process.env.B2_APPLICATION_KEY;

  if (!endpoint || !region || !keyId || !applicationKey) {
    throw new Error("Configuration Backblaze incomplète dans Vercel.");
  }

  return new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: keyId,
      secretAccessKey: applicationKey
    }
  });
}

async function authenticate(request) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  if (!token) {
    return { error: "Session manquante.", status: 401 };
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data?.user) {
    return {
      error: "Session invalide. Reconnecte-toi.",
      status: 401
    };
  }

  return { user: data.user };
}

function getBucket() {
  const bucket = process.env.B2_BUCKET;

  if (!bucket) {
    throw new Error("Nom du bucket Backblaze manquant.");
  }

  return bucket;
}

// Appel sécurisé à l'API native Backblaze
async function b2Request(url, token, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.message || data.code || `Erreur Backblaze (${response.status}).`
    );
  }

  return data;
}

// Configuration CORS native
async function configureNativeCors() {
  const keyId = process.env.B2_KEY_ID;
  const applicationKey = process.env.B2_APPLICATION_KEY;
  const bucketName = getBucket();

  // Authentification Backblaze
  const basicToken = Buffer.from(
    `${keyId}:${applicationKey}`
  ).toString("base64");

  const authResponse = await fetch(
    "https://api.backblazeb2.com/b2api/v4/b2_authorize_account",
    {
      headers: {
        Authorization: `Basic ${basicToken}`
      }
    }
  );

  const authData = await authResponse.json().catch(() => ({}));

  if (!authResponse.ok) {
    throw new Error(
      authData.message || "Échec de l'authentification Backblaze."
    );
  }

  const apiUrl = authData.apiInfo?.storageApi?.apiUrl;

if (!apiUrl) {
  throw new Error(
    "Backblaze n'a pas retourné son adresse API. Vérifie l'authentification."
  );
}
  const accountToken = authData.authorizationToken;
  const accountId = authData.accountId;

  // Recherche du bucket
  const bucketData = await b2Request(
    `${apiUrl}/b2api/v4/b2_list_buckets`,
    accountToken,
    {
      accountId,
      bucketName
    }
  );

  const bucketInfo = (bucketData.buckets || []).find(
    item => item.bucketName === bucketName
  );

  if (!bucketInfo) {
    throw new Error("Bucket introuvable dans ton compte Backblaze.");
  }

  // Conservation des règles existantes
  const existingRules = bucketInfo.corsRules || [];

  const alreadyConfigured = existingRules.some(rule =>
    (rule.allowedOrigins || []).includes(APP_ORIGIN) &&
    (rule.allowedOperations || []).includes("s3_put")
  );

  if (alreadyConfigured) {
    return {
      success: true,
      message: "La règle CORS est déjà configurée."
    };
  }

  const newRule = {
    corsRuleName: "dnMedStudyUpload",
    allowedOrigins: [APP_ORIGIN],
    allowedOperations: ["s3_put"],
    allowedHeaders: ["content-type"],
    exposeHeaders: [],
    maxAgeSeconds: 3600
  };

  // Mise à jour native du bucket
  await b2Request(
    `${apiUrl}/b2api/v4/b2_update_bucket`,
    accountToken,
    {
      accountId,
      bucketId: bucketInfo.bucketId,
      corsRules: [
        ...existingRules,
        newRule
      ]
    }
  );

  return {
    success: true,
    message: "Configuration CORS native enregistrée."
  };
}

export async function POST(request) {
  try {
    const auth = await authenticate(request);

    if (auth.error) {
      return jsonError(auth.error, auth.status);
    }

    const body = await request.json();
    const action = body?.action;
    const user = auth.user;

    const s3 = getB2Client();
    const bucket = getBucket();

    // Configuration CORS
    if (action === "configure-cors") {
      if (
        (user.email || "").toLowerCase() !== ADMIN_EMAIL.toLowerCase()
      ) {
        return jsonError("Accès réservé à l'administrateur.", 403);
      }

      const result = await configureNativeCors();

      return NextResponse.json(result);
    }

    // Publication
    if (action === "upload") {
      if (
        (user.email || "").toLowerCase() !== ADMIN_EMAIL.toLowerCase()
      ) {
        return jsonError(
          "Seul l'administrateur peut publier des documents.",
          403
        );
      }

      const fileName = String(body.fileName || "");
      const contentType = String(body.contentType || "");
      const fileSize = Number(body.fileSize || 0);

      const extension = fileName.split(".").pop().toLowerCase();

      if (
        !FORMATS[extension] ||
        FORMATS[extension] !== contentType
      ) {
        return jsonError("Format refusé. Utilise PDF, PPT ou PPTX.");
      }

      if (
        !Number.isFinite(fileSize) ||
        fileSize <= 0 ||
        fileSize > MAX_FILE_SIZE
      ) {
        return jsonError(
          "Le fichier doit peser entre 1 octet et 100 Mo."
        );
      }

      // Vérification et configuration automatique CORS
      await configureNativeCors();

      const safeName = fileName
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .slice(-120);

      const storageKey =
        `courses/${user.id}/${Date.now()}_${randomUUID()}_${safeName}`;

      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: storageKey,
        ContentType: contentType
      });

      const uploadUrl = await getSignedUrl(s3, command, {
        expiresIn: 900
      });

      return NextResponse.json({
        uploadUrl,
        storageKey
      });
    }

    // Téléchargement
    if (action === "download") {
      const storageKey = String(body.storageKey || "");

      if (
        !storageKey.startsWith("courses/") ||
        storageKey.split("/").includes("..") ||
        storageKey.includes("\\")
      ) {
        return jsonError("Clé de document invalide.");
      }

      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: storageKey
      });

      const downloadUrl = await getSignedUrl(s3, command, {
        expiresIn: 900
      });

      return NextResponse.json({ downloadUrl });
    }

    return jsonError("Action non reconnue.");

  } catch (error) {
    console.error("Erreur API Backblaze :", error);

    return jsonError(
      error?.message || "Erreur interne du service de stockage.",
      500
    );
  }
}
