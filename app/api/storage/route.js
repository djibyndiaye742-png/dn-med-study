import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";

import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  PutBucketCorsCommand
} from "@aws-sdk/client-s3";

import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const runtime = "nodejs";

const ADMIN_EMAIL = "djibyndiaye742@gmail.com";
const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100 Mo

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
    throw new Error("Configuration Supabase manquante sur le serveur.");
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
    throw new Error(
      "Configuration Backblaze B2 incomplète dans les variables Vercel."
    );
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
    return {
      error: "Session manquante.",
      status: 401
    };
  }

  const supabase = getSupabaseAdminClient();

  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data?.user) {
    return {
      error: "Session invalide. Reconnecte-toi.",
      status: 401
    };
  }

  return {
    user: data.user
  };
}

function getBucket() {
  const bucket = process.env.B2_BUCKET;

  if (!bucket) {
    throw new Error("Nom du bucket Backblaze manquant.");
  }

  return bucket;
}

export async function POST(request) {
  try {
    // AUTHENTIFICATION
    const auth = await authenticate(request);

    if (auth.error) {
      return jsonError(auth.error, auth.status);
    }

    const body = await request.json();

    const action = body?.action;
    const user = auth.user;

    const s3 = getB2Client();
    const bucket = getBucket();

    // CONFIGURATION CORS BACKBLAZE
    if (action === "configure-cors") {
      if (
        (user.email || "").toLowerCase() !== ADMIN_EMAIL.toLowerCase()
      ) {
        return jsonError(
          "Accès réservé à l'administrateur.",
          403
        );
      }

      await s3.send(
        new PutBucketCorsCommand({
          Bucket: bucket,
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedOrigins: [
                  "https://dn-med-study.vercel.app"
                ],
                AllowedMethods: ["PUT"],
                AllowedHeaders: ["*"],
                MaxAgeSeconds: 3600
              }
            ]
          }
        })
      );

      return NextResponse.json({
        success: true,
        message: "Règle CORS configurée avec succès."
      });
    }

    // ENVOI D'UN DOCUMENT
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
        return jsonError(
          "Format refusé. Utilise PDF, PPT ou PPTX."
        );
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

    // TÉLÉCHARGEMENT D'UN DOCUMENT
    if (action === "download") {
      const storageKey = String(body.storageKey || "");

      if (
        !storageKey.startsWith("courses/") ||
        storageKey.split("/").includes("..") ||
        storageKey.includes("\\")
      ) {
        return jsonError(
          "Clé de document invalide.",
          400
        );
      }

      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: storageKey
      });

      const downloadUrl = await getSignedUrl(s3, command, {
        expiresIn: 900
      });

      return NextResponse.json({
        downloadUrl
      });
    }

    return jsonError("Action non reconnue.");

  } catch (error) {
    console.error("Erreur API Backblaze :", error);

    return jsonError(
      error?.message ||
        "Erreur interne du service de stockage.",
      500
    );
  }
      }
