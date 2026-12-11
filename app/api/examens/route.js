import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { OfficeParser } from "officeparser";
import { toMarkdown } from "@mdgate/ppt";

export const runtime = "nodejs";
export const maxDuration = 60;

const ADMIN_EMAIL = "djibyndiaye742@gmail.com";
const BUCKET = "cours-pdf";
const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

const MAX_DOCUMENTS = 30;
const MAX_TOTAL_BYTES = 28 * 1024 * 1024;
const MAX_TEXT_PER_POWERPOINT = 100000;
const MAX_TOTAL_POWERPOINT_TEXT = 300000;

const b2 = new S3Client({
  endpoint: process.env.B2_ENDPOINT,
  region: process.env.B2_REGION,
  credentials: {
    accessKeyId: process.env.B2_KEY_ID,
    secretAccessKey: process.env.B2_APPLICATION_KEY
  }
});

function jsonError(message, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function extractJson(text) {
  const cleaned = String(text || "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {}

  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");

  if (first >= 0 && last > first) {
    return JSON.parse(cleaned.slice(first, last + 1));
  }

  throw new Error("La réponse de l'IA n'est pas un JSON valide. Réessaie.");
}

async function callGemini(apiKey, parts, {
  temperature = 0.2,
  maxOutputTokens = 8192
} = {}) {
  let lastError = "Erreur Gemini.";

  for (const model of MODELS) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 52000);

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              temperature,
              maxOutputTokens,
              responseMimeType: "application/json"
            }
          }),
          signal: controller.signal
        }
      );

      const data = await response.json();

      if (response.ok) {
        const text = data.candidates?.[0]?.content?.parts
          ?.map(p => p.text || "")
          .join("\n")
          .trim();

        if (!text) {
          throw new Error("Gemini n'a retourné aucun contenu.");
        }

        return extractJson(text);
      }

      lastError = data.error?.message || "Erreur Gemini.";

      if (![429, 500, 503].includes(response.status)) {
        throw new Error(lastError);
      }

    } catch (error) {
      lastError = error.name === "AbortError"
        ? "Le traitement a dépassé le délai autorisé."
        : error.message;

      if (!/429|500|503|temporarily|unavailable/i.test(lastError)) {
        throw new Error(lastError);
      }

    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error(lastError);
}

async function authenticate(request) {
  const token = request.headers
    .get("authorization")
    ?.replace(/^Bearer\s+/i, "");

  if (!token) {
    return { error: jsonError("Connecte-toi pour continuer.", 401) };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anon || !serviceKey) {
    return {
      error: jsonError("Configuration Supabase serveur incomplète.", 500)
    };
  }

  const authClient = createClient(url, anon, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });

  const { data, error } = await authClient.auth.getUser(token);

  if (error || !data?.user) {
    return {
      error: jsonError("Session invalide. Reconnecte-toi.", 401)
    };
  }

  return {
    user: data.user,
    isAdmin:
      String(data.user.email || "").toLowerCase() === ADMIN_EMAIL,
    admin: createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    })
  };
}

/* =========================================
   LECTURE D'UN PDF DEPUIS BACKBLAZE
========================================= */

async function readPdfFromBackblaze(storageKey) {
  if (
    !storageKey ||
    typeof storageKey !== "string" ||
    !storageKey.startsWith("courses/") ||
    storageKey.includes("..")
  ) {
    throw new Error("Clé Backblaze invalide.");
  }

  if (
    !process.env.B2_ENDPOINT ||
    !process.env.B2_REGION ||
    !process.env.B2_KEY_ID ||
    !process.env.B2_APPLICATION_KEY ||
    !process.env.B2_BUCKET
  ) {
    throw new Error("Configuration Backblaze incomplète dans Vercel.");
  }

  const result = await b2.send(
    new GetObjectCommand({
      Bucket: process.env.B2_BUCKET,
      Key: storageKey
    })
  );

  if (!result.Body) {
    throw new Error("Impossible de lire le PDF depuis Backblaze.");
  }

  const bytes = await result.Body.transformToByteArray();
  const buffer = Buffer.from(bytes);

  if (!buffer.length || buffer.subarray(0, 4).toString() !== "%PDF") {
    throw new Error("Le fichier Backblaze n'est pas un PDF valide.");
  }

  return buffer;
}

/* =========================================
   IDENTIFIER L'EXTENSION D'UN DOCUMENT
========================================= */

function getCourseExtension(url, title) {
  const titleMatch = String(title || "").match(/\.([a-z0-9]+)$/i);

  if (titleMatch) {
    return titleMatch[1].toLowerCase();
  }

  const cleanUrl = String(url || "").split(/[?#]/)[0];

  const urlMatch = cleanUrl.match(/\.([a-z0-9]+)$/i);

  return urlMatch ? urlMatch[1].toLowerCase() : "";
}

/* =========================================
   TÉLÉCHARGER UN DOCUMENT
   HTTPS OU BACKBLAZE B2
========================================= */

async function downloadCourse(url, title) {
  let buffer;

  if (/^b2:\/\//i.test(url || "")) {
    const storageKey = url.replace(/^b2:\/\//i, "");

    if (
      !storageKey.startsWith("courses/") ||
      storageKey.includes("..")
    ) {
      throw new Error(`Clé Backblaze invalide pour « ${title} ».`);
    }

    if (
      !process.env.B2_ENDPOINT ||
      !process.env.B2_REGION ||
      !process.env.B2_KEY_ID ||
      !process.env.B2_APPLICATION_KEY ||
      !process.env.B2_BUCKET
    ) {
      throw new Error("Configuration Backblaze incomplète dans Vercel.");
    }

    const result = await b2.send(
      new GetObjectCommand({
        Bucket: process.env.B2_BUCKET,
        Key: storageKey
      })
    );

    if (!result.Body) {
      throw new Error(`Impossible de lire « ${title} » sur Backblaze.`);
    }

    const bytes = await result.Body.transformToByteArray();
    buffer = Buffer.from(bytes);

  } else if (/^https:\/\//i.test(url || "")) {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(18000)
    });

    if (!response.ok) {
      throw new Error(`Impossible de télécharger « ${title} ».`);
    }

    buffer = Buffer.from(await response.arrayBuffer());

  } else {
    throw new Error(`Lien invalide pour le cours « ${title} ».`);
  }

  if (!buffer.length) {
    throw new Error(`Le document « ${title} » est vide.`);
  }

  return buffer;
}

/* =========================================
   LECTURE DES PDF ET POWERPOINT
========================================= */

async function readCourseDocument(url, title) {
  const buffer = await downloadCourse(url, title);
  const extension = getCourseExtension(url, title);

  /* PDF */

  if (
    extension === "pdf" ||
    buffer.subarray(0, 4).toString() === "%PDF"
  ) {
    if (buffer.subarray(0, 4).toString() !== "%PDF") {
      throw new Error(`Le PDF « ${title} » est invalide.`);
    }

    return {
      type: "pdf",
      buffer
    };
  }

  /* ANCIEN POWERPOINT .PPT */

  if (extension === "ppt") {
    try {
      const markdown = await toMarkdown(buffer);
      const text = String(markdown || "").trim();

      if (!text) {
        throw new Error("Aucun texte exploitable dans les diapositives.");
      }

      if (text.length > MAX_TEXT_PER_POWERPOINT) {
        throw new Error("Le contenu dépasse la limite autorisée.");
      }

      return {
        type: "powerpoint",
        text
      };

    } catch (error) {
      throw new Error(
        `Impossible de lire l'ancien PowerPoint « ${title} » : ${error.message}`
      );
    }
  }

  /* POWERPOINT RÉCENT ET FORMATS APPARENTÉS */

  const powerpointExtensions = [
    "pptx",
    "pptm",
    "ppsx",
    "ppsm",
    "potx",
    "potm"
  ];

  if (
    powerpointExtensions.includes(extension) ||
    buffer.subarray(0, 2).toString() === "PK"
  ) {
    try {
      const ast = await OfficeParser.parseOffice(buffer);
      const extracted = await ast.to("text");

      const text = String(
        typeof extracted === "string"
          ? extracted
          : extracted?.value || ""
      ).trim();

      if (!text) {
        throw new Error("Aucun texte exploitable dans les diapositives.");
      }

      if (text.length > MAX_TEXT_PER_POWERPOINT) {
        throw new Error("Le contenu dépasse la limite autorisée.");
      }

      return {
        type: "powerpoint",
        text
      };

    } catch (error) {
      throw new Error(
        `Impossible de lire le PowerPoint « ${title} » : ${error.message}`
      );
    }
  }

  throw new Error(
    `Le document « ${title} » n'est pas reconnu. Utilise un PDF ou un PowerPoint pris en charge.`
  );
}

/* =========================================
   ROUTE PRINCIPALE
========================================= */

export async function POST(request) {
  try {
    const auth = await authenticate(request);
    if (auth.error) return auth.error;

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return jsonError("GEMINI_API_KEY est absente de Vercel.", 500);
    }

    const contentType = request.headers.get("content-type") || "";

    let action;
    let subjectId;
    let body;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      action = String(formData.get("action") || "");
      subjectId = String(formData.get("subjectId") || "");
    } else {
      body = await request.json();
      action = String(body.action || "");
      subjectId = String(body.subjectId || "");
    }

    if (!subjectId) {
      return jsonError("Sélectionne une matière.");
    }

    /* =====================================
       CONFIGURER LE MODÈLE D'EXAMEN
    ===================================== */

    if (action === "configure") {
      if (!auth.isAdmin) {
        return jsonError("Réservé à l'administrateur.", 403);
      }

      const storageKey = String(body?.storageKey || "");
      const referenceName = String(
        body?.referenceName || "sujet-reference.pdf"
      );

      if (!storageKey) {
        return jsonError("Clé du PDF Backblaze manquante.");
      }

      if (!referenceName.toLowerCase().endsWith(".pdf")) {
        return jsonError("Le sujet de référence doit être un PDF.");
      }

      const { data: subject, error: subjectError } = await auth.admin
        .from("matieres")
        .select("id,nom,universite,filiere,niveau,semestre")
        .eq("id", subjectId)
        .maybeSingle();

      if (subjectError) throw subjectError;

      if (!subject) {
        return jsonError("Matière introuvable.", 404);
      }

      const referenceBytes = await readPdfFromBackblaze(storageKey);

      const analysisPrompt = `Tu es un analyste d'épreuves universitaires.
Analyse le PDF joint UNIQUEMENT pour en extraire le FORMAT et la STRUCTURE.

Il est STRICTEMENT INTERDIT d'extraire, mémoriser, reformuler ou réutiliser ses questions, réponses, thèmes scientifiques, cas cliniques ou faits de contenu.
Ignore totalement le fond scientifique.

Retourne un JSON strict avec ces champs :
{
"type_epreuve":"...",
"duree":"... ou null",
"bareme":"... ou null",
"consignes_generales":[],
"sections":[
{
"ordre":1,
"intitule":"...",
"type_questions":"QCM/QROC/cas clinique/...",
"nombre_questions":0,
"points":null,
"sous_structure":"..."
}
],
"types_questions":[],
"presentation":"...",
"regles_de_mise_en_page":[],
"elements_variables_a_conserver":[],
"resume_format":"Description concise et précise du modèle à reproduire"
}

Si une information n'est pas visible, utilise null ou indique qu'elle est inconnue.
Ne cite aucune question du sujet.`;

      const profile = await callGemini(apiKey, [
        { text: analysisPrompt },
        {
          inlineData: {
            mimeType: "application/pdf",
            data: referenceBytes.toString("base64")
          }
        }
      ], {
        temperature: 0.1,
        maxOutputTokens: 3500
      });

      const safeName = referenceName.replace(/[^a-zA-Z0-9._-]/g, "_");

      const storagePath =
        `exam-templates/${subjectId}/${Date.now()}_${safeName}`;

      const { error: uploadError } = await auth.admin.storage
        .from(BUCKET)
        .upload(storagePath, referenceBytes, {
          contentType: "application/pdf",
          upsert: true,
          cacheControl: "3600"
        });

      if (uploadError) throw uploadError;

      const { data: publicData } = auth.admin.storage
        .from(BUCKET)
        .getPublicUrl(storagePath);

      const { error: saveError } = await auth.admin
        .from("exam_templates")
        .upsert({
          subject_id: subjectId,
          subject_name: subject.nom,
          reference_path: storagePath,
          reference_url: publicData?.publicUrl || null,
          reference_name: referenceName,
          format_profile: profile,
          created_by: auth.user.id,
          updated_at: new Date().toISOString()
        }, {
          onConflict: "subject_id"
        });

      if (saveError) throw saveError;

      return NextResponse.json({
        success: true,
        subject: subject.nom,
        formatProfile: profile,
        message: `Modèle de présentation enregistré pour ${subject.nom}.`
      });
    }

    /* =====================================
       GÉNÉRER LES EXAMENS
    ===================================== */

    if (action === "generate") {
      const count = Math.max(1, Math.min(5, Number(body?.count) || 1));

      const { data: template, error: templateError } = await auth.admin
        .from("exam_templates")
        .select("format_profile,subject_name")
        .eq("subject_id", subjectId)
        .maybeSingle();

      if (templateError) throw templateError;

      if (!template?.format_profile) {
        return jsonError(
          "Aucun modèle d'examen n'a encore été configuré pour cette matière par l'administrateur.",
          404
        );
      }

      const { data: subject, error: subjectError } = await auth.admin
        .from("matieres")
        .select("id,nom,universite,filiere,niveau,semestre")
        .eq("id", subjectId)
        .maybeSingle();

      if (subjectError) throw subjectError;

      if (!subject) {
        return jsonError("Matière introuvable.", 404);
      }

      const { data: courses, error: coursesError } = await auth.admin
        .from("cours")
        .select("id,titre,url,pdf_url")
        .eq("matiere_id", subjectId)
        .order("created_at", { ascending: true });

      if (coursesError) throw coursesError;

      const programCourses = (courses || []).filter(
        course => course.pdf_url || course.url
      );

      if (!programCourses.length) {
        return jsonError(
          "Aucun cours n'est publié dans cette matière. Ajoute d'abord les cours du programme."
        );
      }

      if (programCourses.length > MAX_DOCUMENTS) {
        return jsonError(
          `Cette matière contient ${programCourses.length} documents. La génération accepte jusqu'à ${MAX_DOCUMENTS} documents par sujet.`,
          413
        );
      }

      const documentParts = [];

      let totalBytes = 0;
      let totalExtractedText = 0;
      let pdfCount = 0;
      let powerpointCount = 0;

      for (const course of programCourses) {
        const title = course.titre || "Cours sans titre";
        const url = course.pdf_url || course.url;

        const document = await readCourseDocument(url, title);

        totalBytes += document.buffer?.length || 0;

        if (totalBytes > MAX_TOTAL_BYTES) {
          return jsonError(
            "Le volume total des documents dépasse 28 Mo. Réduis la taille des fichiers ou divise les documents.",
            413
          );
        }

        documentParts.push({
          text: `DOCUMENT DU PROGRAMME — ${title}`
        });

        if (document.type === "pdf") {
          pdfCount++;

          documentParts.push({
            inlineData: {
              mimeType: "application/pdf",
              data: document.buffer.toString("base64")
            }
          });
        }

        if (document.type === "powerpoint") {
          powerpointCount++;
          totalExtractedText += document.text.length;

          if (totalExtractedText > MAX_TOTAL_POWERPOINT_TEXT) {
            return jsonError(
              "Le texte total des PowerPoint dépasse la limite autorisée. Divise les présentations en plusieurs documents.",
              413
            );
          }

          documentParts.push({
            text: `CONTENU DES DIAPOSITIVES DU POWERPOINT :
${document.text}`
          });
        }
      }

      /* RÉCUPÉRER LES ANCIENS EXAMENS */

      const { data: previous } = await auth.admin
        .from("generated_exams")
        .select("content,created_at")
        .eq("subject_id", subjectId)
        .order("created_at", { ascending: false })
        .limit(8);

      const previousStems = (previous || [])
        .flatMap(row =>
          (row.content?.questions || [])
            .map(q => q.question || q.enonce || "")
        )
        .filter(Boolean)
        .slice(0, 80);

      /* CONSIGNES DE GÉNÉRATION */

      const generationPrompt = `Tu es un jury universitaire expérimenté de la FMPOS.
Tu dois créer ${count} sujet(s) d'examen entièrement inédit(s) pour la matière « ${subject.nom} » (${subject.niveau || "niveau non précisé"}, ${subject.filiere || "filière non précisée"}, ${subject.universite || "université non précisée"}).

RÉFÉRENCE DE FORME (SEULEMENT) :
${JSON.stringify(template.format_profile)}

RÈGLE ABSOLUE SUR LA RÉFÉRENCE :
ce profil décrit uniquement la présentation, les consignes, la structure, le type de questions, la durée et le barème. Ne déduis aucun contenu scientifique de l'ancien sujet. N'en reproduis aucune question.

SOURCE DU FOND :
les documents joints constituent le programme à évaluer.
Ils comprennent des PDF et des présentations PowerPoint.
Le texte des diapositives PowerPoint a été extrait et ajouté au contenu.
Utilise toutes les parties et répartis les questions de façon équilibrée sur l'ensemble des cours.
N'invente pas de notions absentes des documents.
Les titres des documents permettent d'identifier les cours auxquels appartient leur contenu.

ANTI-RÉPÉTITION :
les ${count} sujets demandés doivent être différents entre eux. Évite également de reprendre les questions déjà utilisées dans les précédents examens : ${JSON.stringify(previousStems)}.

EXIGENCES :
reproduis fidèlement la structure du modèle, les types de questions, les consignes et le barème. Respecte le niveau universitaire. Les questions doivent être précises, sans ambiguïté, et scientifiquement exactes selon les cours. Fournis un corrigé séparé et détaillé pour chaque sujet.

Réponds uniquement en JSON valide selon cette structure :
{
"exams":[
{
"title":"Examen blanc 1 — ${subject.nom}",
"instructions":"...",
"duration":"...",
"total_points":20,
"sections":[
{
"title":"...",
"type":"QCM/QROC/cas clinique/...",
"questions":[
{
"number":1,
"question":"...",
"options":{"A":"...","B":"...","C":"...","D":"..."},
"points":1,
"correct_answers":["A"],
"correction":"Explication détaillée et fidèle au cours."
}
]
}
],
"questions":[
{
"number":1,
"question":"...",
"type":"...",
"options":{},
"points":1,
"correct_answers":["A"],
"correction":"..."
}
],
"coverage":["Cours ou chapitre évalué"]
}
]
}

Le champ questions doit contenir toutes les questions dans l'ordre, même si elles sont aussi regroupées dans sections.
Retourne exactement ${count} examens. Ne mets aucun texte hors JSON.`;

      const generated = await callGemini(apiKey, [
        { text: generationPrompt },
        ...documentParts
      ], {
        temperature: 0.55,
        maxOutputTokens: 16000
      });

      if (
        !Array.isArray(generated.exams) ||
        generated.exams.length !== count
      ) {
        throw new Error(
          `L'IA a retourné ${generated.exams?.length || 0} examen(s) au lieu de ${count}. Réessaie avec un nombre inférieur.`
        );
      }

      /* ENREGISTRER LES EXAMENS */

      const records = generated.exams.map((exam, index) => ({
        subject_id: subjectId,
        subject_name: subject.nom,
        user_id: auth.user.id,
        title: exam.title || `Examen blanc ${index + 1} — ${subject.nom}`,
        exam_number: index + 1,
        content: exam
      }));

      const { error: saveError } = await auth.admin
        .from("generated_exams")
        .insert(records);

      if (saveError) throw saveError;

      return NextResponse.json({
        success: true,
        subject: subject.nom,
        exams: generated.exams,
        message:
          `${count} examen(s) généré(s) à partir de ${programCourses.length} documents : ${pdfCount} PDF et ${powerpointCount} PowerPoint.`
      });
    }

    return jsonError("Action inconnue.");

  } catch (error) {
    console.error("Générateur d'examens :", error);

    return jsonError(
      error.message || "Une erreur est survenue pendant la génération.",
      500
    );
  }
  }
