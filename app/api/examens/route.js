import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { toMarkdown as readOldPpt } from "@mdgate/ppt";
import { toMarkdown as readPptx } from "@mdgate/pptx";
import { jsonrepair } from "jsonrepair";

export const runtime = "nodejs";
export const maxDuration = 60;

const ADMIN_EMAIL = "djibyndiaye742@gmail.com";
const BUCKET = "cours-pdf";

const MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite"
];

const MAX_DOCUMENTS = 30;
const MAX_TOTAL_BYTES = 15 * 1024 * 1024;
const MAX_TEXT_PER_DOCUMENT = 100000;
const MAX_TOTAL_TEXT = 300000;

const b2 = new S3Client({
  endpoint: process.env.B2_ENDPOINT,
  region: process.env.B2_REGION,
  credentials: {
    accessKeyId: process.env.B2_KEY_ID,
    secretAccessKey: process.env.B2_APPLICATION_KEY
  }
});

/* =========================================
   RÉPONSES ET ERREURS
========================================= */

function jsonError(message, status = 400) {
  return NextResponse.json(
    { success: false, error: message },
    { status }
  );
}

/* =========================================
   EXTRACTION ET RÉPARATION DU JSON GEMINI
========================================= */

function extractJson(text) {
  let cleaned = String(text || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");

  if (first >= 0 && last >= first) {
    cleaned = cleaned.slice(first, last + 1);
  }

  try {
    return JSON.parse(cleaned);
  } catch (firstError) {
    try {
      return JSON.parse(jsonrepair(cleaned));
    } catch {
      throw new Error(
        "La réponse de Gemini est incomplète ou invalide. Réessaie avec moins d'examens."
      );
    }
  }
}

/* =========================================
   APPEL GEMINI AVEC GESTION DES ERREURS
========================================= */

async function callGemini(apiKey, parts, {
  temperature = 0.2,
  maxOutputTokens = 8192
} = {}) {
  let lastError = "Erreur Gemini.";

  for (const model of MODELS) {
    const controller = new AbortController();

    const timeout = setTimeout(
      () => controller.abort(),
      45000
    );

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
            contents: [
              {
                role: "user",
                parts
              }
            ],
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

      if (!response.ok) {
        lastError =
          data.error?.message || "Erreur de communication avec Gemini.";

        if (
          response.status === 429 ||
          response.status === 500 ||
          response.status === 503
        ) {
          continue;
        }

        throw new Error(lastError);
      }

      const candidate = data.candidates?.[0];

      if (!candidate) {
        lastError = "Gemini n'a retourné aucun résultat.";
        continue;
      }

      if (candidate.finishReason === "MAX_TOKENS") {
        lastError =
          "La réponse de Gemini est trop longue et a été coupée. Réduis le nombre d'examens demandés.";
        continue;
      }

      const rawText = candidate.content?.parts
        ?.map(part => part.text || "")
        .join("\n")
        .trim();

      if (!rawText) {
        lastError = "Gemini a retourné une réponse vide.";
        continue;
      }

      try {
        return extractJson(rawText);
      } catch (error) {
        lastError = error.message;
        continue;
      }

    } catch (error) {
      lastError =
        error.name === "AbortError"
          ? "Gemini met trop de temps à répondre. Réessaie."
          : error.message;

      if (
        !/429|500|503|temporarily|unavailable/i.test(lastError)
      ) {
        throw new Error(lastError);
      }

    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error(lastError);
}

/* =========================================
   AUTHENTIFICATION
========================================= */

async function authenticate(request) {
  const token = request.headers
    .get("authorization")
    ?.replace(/^Bearer\s+/i, "");

  if (!token) {
    return {
      error: jsonError("Connecte-toi pour continuer.", 401)
    };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const serviceKey =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anon || !serviceKey) {
    return {
      error: jsonError(
        "Configuration Supabase serveur incomplète.",
        500
      )
    };
  }

  const authClient = createClient(url, anon, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });

  const { data, error } =
    await authClient.auth.getUser(token);

  if (error || !data?.user) {
    return {
      error: jsonError(
        "Session invalide. Reconnecte-toi.",
        401
      )
    };
  }

  return {
    user: data.user,

    isAdmin:
      String(data.user.email || "").toLowerCase() ===
      ADMIN_EMAIL,

    admin: createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    })
  };
}

/* =========================================
   CONFIGURATION BACKBLAZE
========================================= */

function checkBackblazeConfiguration() {
  const required = [
    "B2_ENDPOINT",
    "B2_REGION",
    "B2_KEY_ID",
    "B2_APPLICATION_KEY",
    "B2_BUCKET"
  ];

  const missing = required.filter(
    key => !process.env[key]
  );

  if (missing.length) {
    throw new Error(
      `Configuration Backblaze incomplète : ${missing.join(", ")}.`
    );
  }
}

/* =========================================
   LECTURE DU PDF DE RÉFÉRENCE
========================================= */

async function readPdfFromBackblaze(storageKey) {
  if (
    typeof storageKey !== "string" ||
    !storageKey.startsWith("courses/") ||
    storageKey.includes("..")
  ) {
    throw new Error("Clé Backblaze invalide.");
  }

  checkBackblazeConfiguration();

  const result = await b2.send(
    new GetObjectCommand({
      Bucket: process.env.B2_BUCKET,
      Key: storageKey
    })
  );

  if (!result.Body) {
    throw new Error(
      "Impossible de lire le PDF depuis Backblaze."
    );
  }

  const bytes = await result.Body.transformToByteArray();
  const buffer = Buffer.from(bytes);

  if (
    !buffer.length ||
    buffer.subarray(0, 4).toString() !== "%PDF"
  ) {
    throw new Error("Le fichier de référence n'est pas un PDF valide.");
  }

  return buffer;
}

/* =========================================
   RECONNAISSANCE DES EXTENSIONS
========================================= */

function getCourseExtension(url, title) {
  const titleMatch = String(title || "")
    .match(/\.([a-z0-9]+)$/i);

  if (titleMatch) {
    return titleMatch[1].toLowerCase();
  }

  const cleanUrl = String(url || "").split(/[?#]/)[0];

  try {
    const pathname = /^https:\/\//i.test(cleanUrl)
      ? new URL(cleanUrl).pathname
      : cleanUrl;

    const match = pathname.match(/\.([a-z0-9]+)$/i);

    return match ? match[1].toLowerCase() : "";
  } catch {
    return "";
  }
}

/* =========================================
   TÉLÉCHARGEMENT HTTPS OU BACKBLAZE
========================================= */

async function downloadCourse(url, title) {
  let buffer;

  if (/^b2:\/\//i.test(url || "")) {
    const storageKey = url.replace(/^b2:\/\//i, "");

    if (
      !storageKey.startsWith("courses/") ||
      storageKey.includes("..")
    ) {
      throw new Error(
        `Clé Backblaze invalide pour « ${title} ».`
      );
    }

    checkBackblazeConfiguration();

    const result = await b2.send(
      new GetObjectCommand({
        Bucket: process.env.B2_BUCKET,
        Key: storageKey
      })
    );

    if (!result.Body) {
      throw new Error(
        `Impossible de lire « ${title} » sur Backblaze.`
      );
    }

    const bytes = await result.Body.transformToByteArray();

    buffer = Buffer.from(bytes);

  } else if (/^https:\/\//i.test(url || "")) {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      throw new Error(
        `Impossible de télécharger « ${title} ».`
      );
    }

    buffer = Buffer.from(
      await response.arrayBuffer()
    );

  } else {
    throw new Error(
      `Lien invalide pour le cours « ${title} ».`
    );
  }

  if (!buffer.length) {
    throw new Error(`Le document « ${title} » est vide.`);
  }

  return buffer;
}

/* =========================================
   EXTRACTION PDF ET POWERPOINT
========================================= */

async function readCourseDocument(url, title) {
  const buffer = await downloadCourse(url, title);

  const extension = getCourseExtension(url, title);

  const signature = buffer
    .subarray(0, 8)
    .toString("hex")
    .toLowerCase();

  /* PDF */

  if (
    extension === "pdf" ||
    buffer.subarray(0, 4).toString() === "%PDF"
  ) {
    if (buffer.subarray(0, 4).toString() !== "%PDF") {
      throw new Error(
        `Le PDF « ${title} » est endommagé ou invalide.`
      );
    }

    return {
      type: "pdf",
      buffer
    };
  }

  /* POWERPOINT ANCIEN .PPT */

  const oldPowerPointFormats = [
    "ppt",
    "pps",
    "pot"
  ];

  if (
    oldPowerPointFormats.includes(extension) ||
    signature.startsWith("d0cf11e0a1b11ae1")
  ) {
    try {
      const markdown = await readOldPpt(
        new Uint8Array(buffer)
      );

      const text = String(markdown || "").trim();

      if (!text) {
        throw new Error(
          "Aucun texte n'a été trouvé dans les diapositives."
        );
      }

      if (text.length > MAX_TEXT_PER_DOCUMENT) {
        throw new Error(
          "La présentation dépasse la limite de texte autorisée."
        );
      }

      return {
        type: "powerpoint",
        text
      };

    } catch (error) {
      throw new Error(
        `Erreur de lecture du PowerPoint « ${title} » : ${error.message}`
      );
    }
  }

  /* POWERPOINT RÉCENT */

  const newPowerPointFormats = [
    "pptx",
    "pptm",
    "ppsx",
    "ppsm",
    "potx",
    "potm"
  ];

  if (
    newPowerPointFormats.includes(extension) ||
    buffer.subarray(0, 2).toString() === "PK"
  ) {
    try {
      const markdown = await readPptx(
        new Uint8Array(buffer)
      );

      const text = String(markdown || "").trim();

      if (!text) {
        throw new Error(
          "Aucun texte n'a été trouvé dans les diapositives."
        );
      }

      if (text.length > MAX_TEXT_PER_DOCUMENT) {
        throw new Error(
          "La présentation dépasse la limite de texte autorisée."
        );
      }

      return {
        type: "powerpoint",
        text
      };

    } catch (error) {
      throw new Error(
        `Erreur de lecture du PowerPoint « ${title} » : ${error.message}`
      );
    }
  }

  throw new Error(
    `Format non reconnu pour « ${title} ». Utilise un PDF ou un PowerPoint.`
  );
}

/* =========================================
   VALIDATION DES EXAMENS
========================================= */

function validateGeneratedExams(result, count) {
  if (!result || !Array.isArray(result.exams)) {
    throw new Error(
      "Gemini n'a pas retourné la liste des examens attendue."
    );
  }

  if (result.exams.length !== count) {
    throw new Error(
      `Gemini a retourné ${result.exams.length} examen(s) au lieu de ${count}. Réessaie avec un nombre inférieur.`
    );
  }

  for (let index = 0; index < result.exams.length; index++) {
    const exam = result.exams[index];

    if (
      !exam ||
      typeof exam !== "object" ||
      !Array.isArray(exam.questions) ||
      exam.questions.length === 0
    ) {
      throw new Error(
        `L'examen ${index + 1} est incomplet ou ne contient aucune question. Relance la génération.`
      );
    }

    for (const question of exam.questions) {
      if (
        !question.question ||
        typeof question.question !== "string"
      ) {
        throw new Error(
          `Une question de l'examen ${index + 1} est incomplète.`
        );
      }
    }
  }

  return result.exams;
}

/* =========================================
   ROUTE POST
========================================= */

export async function POST(request) {
  try {
    const auth = await authenticate(request);

    if (auth.error) {
      return auth.error;
    }

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return jsonError(
        "GEMINI_API_KEY est absente de Vercel.",
        500
      );
    }

    const contentType =
      request.headers.get("content-type") || "";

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
        return jsonError(
          "Réservé à l'administrateur.",
          403
        );
      }

      const storageKey = String(
        body?.storageKey || ""
      );

      const referenceName = String(
        body?.referenceName || "sujet-reference.pdf"
      );

      if (!storageKey) {
        return jsonError(
          "Clé du PDF Backblaze manquante."
        );
      }

      if (!referenceName.toLowerCase().endsWith(".pdf")) {
        return jsonError(
          "Le sujet de référence doit être un PDF."
        );
      }

      const { data: subject, error: subjectError } =
        await auth.admin
          .from("matieres")
          .select("id,nom,universite,filiere,niveau,semestre")
          .eq("id", subjectId)
          .maybeSingle();

      if (subjectError) throw subjectError;

      if (!subject) {
        return jsonError("Matière introuvable.", 404);
      }

      const referenceBytes =
        await readPdfFromBackblaze(storageKey);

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

      const profile = await callGemini(
        apiKey,
        [
          { text: analysisPrompt },
          {
            inlineData: {
              mimeType: "application/pdf",
              data: referenceBytes.toString("base64")
            }
          }
        ],
        {
          temperature: 0.1,
          maxOutputTokens: 3500
        }
      );

      const safeName = referenceName.replace(
        /[^a-zA-Z0-9._-]/g,
        "_"
      );

      const storagePath =
        `exam-templates/${subjectId}/${Date.now()}_${safeName}`;

      const { error: uploadError } =
        await auth.admin.storage
          .from(BUCKET)
          .upload(storagePath, referenceBytes, {
            contentType: "application/pdf",
            upsert: true,
            cacheControl: "3600"
          });

      if (uploadError) throw uploadError;

      const { data: publicData } =
        auth.admin.storage
          .from(BUCKET)
          .getPublicUrl(storagePath);

      const { error: saveError } =
        await auth.admin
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
        message:
          `Modèle de présentation enregistré pour ${subject.nom}.`
      });
    }

    /* =====================================
       GÉNÉRER LES EXAMENS
    ===================================== */

    if (action === "generate") {
      const count = Math.max(
        1,
        Math.min(5, Number(body?.count) || 1)
      );

      const { data: template, error: templateError } =
        await auth.admin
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

      const { data: subject, error: subjectError } =
        await auth.admin
          .from("matieres")
          .select("id,nom,universite,filiere,niveau,semestre")
          .eq("id", subjectId)
          .maybeSingle();

      if (subjectError) throw subjectError;

      if (!subject) {
        return jsonError("Matière introuvable.", 404);
      }

      const { data: courses, error: coursesError } =
        await auth.admin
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
          "Aucun cours n'est publié dans cette matière."
        );
      }

      if (programCourses.length > MAX_DOCUMENTS) {
        return jsonError(
          `Cette matière contient ${programCourses.length} documents. La limite est de ${MAX_DOCUMENTS} documents par génération.`,
          413
        );
      }

      const documentParts = [];

      let totalBytes = 0;
      let totalText = 0;
      let pdfCount = 0;
      let powerpointCount = 0;

      /* LECTURE DE CHAQUE DOCUMENT */

      for (const course of programCourses) {
        const title =
          course.titre || "Cours sans titre";

        const url =
          course.pdf_url || course.url;

        const document = await readCourseDocument(
          url,
          title
        );

        totalBytes += document.buffer?.length || 0;

        if (totalBytes > MAX_TOTAL_BYTES) {
          return jsonError(
            "Les PDF dépassent ensemble 15 Mo. Réduis leur taille ou divise les documents pour continuer.",
            413
          );
        }

        documentParts.push({
          text: `DOCUMENT DU PROGRAMME : ${title}`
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

          totalText += document.text.length;

          if (totalText > MAX_TOTAL_TEXT) {
            return jsonError(
              "Le texte extrait des PowerPoint est trop volumineux. Divise les présentations en plusieurs documents.",
              413
            );
          }

          documentParts.push({
            text:
              `CONTENU DES DIAPOSITIVES : ${title}\n\n${document.text}`
          });
        }
      }

      /* RÉCUPÉRER LES EXAMENS PRÉCÉDENTS */

      const { data: previous } =
        await auth.admin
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

Tu dois créer exactement ${count} examen(s) inédit(s) pour la matière « ${subject.nom} ».

NIVEAU : ${subject.niveau || "Non précisé"}
FILIÈRE : ${subject.filiere || "Non précisée"}
UNIVERSITÉ : ${subject.universite || "Non précisée"}

MODÈLE DE PRÉSENTATION :
${JSON.stringify(template.format_profile)}

Le modèle sert uniquement à reproduire la forme, la structure, les consignes, les types de questions, la durée et le barème.
Ne reproduis aucune question du modèle.

SOURCE SCIENTIFIQUE :
Les documents transmis représentent le programme de la matière.
Ils comprennent des PDF et des présentations PowerPoint.
Utilise leur contenu réel.
Répartis les questions sur les différents cours.
N'invente aucune notion absente des documents.
Ne néglige pas les chapitres moins volumineux.

ANTI-RÉPÉTITION :
Ne reprends pas les questions des anciens examens :
${JSON.stringify(previousStems)}

EXIGENCES :
- Questions scientifiquement exactes.
- Questions sans ambiguïté.
- Niveau universitaire adapté.
- Corrigé détaillé et fidèle aux documents.
- Respect du modèle de présentation.
- Examens différents entre eux.
- Le champ questions doit contenir toutes les questions dans l'ordre.
- Les questions des sections doivent également figurer dans questions.

FORMAT JSON OBLIGATOIRE :
{
  "exams": [
    {
      "title": "Examen blanc 1",
      "instructions": "...",
      "duration": "...",
      "total_points": 20,
      "sections": [
        {
          "title": "...",
          "type": "QCM/QROC/cas clinique",
          "questions": [
            {
              "number": 1,
              "question": "...",
              "options": {
                "A": "...",
                "B": "...",
                "C": "...",
                "D": "..."
              },
              "points": 1,
              "correct_answers": ["A"],
              "correction": "..."
            }
          ]
        }
      ],
      "questions": [
        {
          "number": 1,
          "question": "...",
          "type": "...",
          "options": {},
          "points": 1,
          "correct_answers": ["A"],
          "correction": "..."
        }
      ],
      "coverage": ["..."]
    }
  ]
}

Retourne exactement ${count} examens.
Retourne uniquement du JSON valide.
N'ajoute aucun commentaire avant ou après le JSON.`;

      /* APPEL GEMINI */

      const generated = await callGemini(
        apiKey,
        [
          { text: generationPrompt },
          ...documentParts
        ],
        {
          temperature: 0.35,
          maxOutputTokens: 20000
        }
      );

      /* VALIDATION */

      const exams = validateGeneratedExams(
        generated,
        count
      );

      /* SAUVEGARDE */

      const records = exams.map((exam, index) => ({
        subject_id: subjectId,
        subject_name: subject.nom,
        user_id: auth.user.id,
        title:
          exam.title ||
          `Examen blanc ${index + 1} — ${subject.nom}`,
        exam_number: index + 1,
        content: exam
      }));

      const { error: saveError } =
        await auth.admin
          .from("generated_exams")
          .insert(records);

      if (saveError) throw saveError;

      return NextResponse.json({
        success: true,
        subject: subject.nom,
        exams,
        message:
          `${count} examen(s) généré(s) à partir de ${programCourses.length} documents : ${pdfCount} PDF et ${powerpointCount} PowerPoint.`
      });
    }

    return jsonError("Action inconnue.");

  } catch (error) {
    console.error(
      "ERREUR GÉNÉRATEUR EXAMENS :",
      error
    );

    return jsonError(
      error.message ||
        "Une erreur est survenue pendant la génération.",
      500
    );
  }
                                  }
