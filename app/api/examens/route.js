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
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_TEXT_PER_DOCUMENT = 100000;
const MAX_SUMMARY_LENGTH = 3000;

const b2 = new S3Client({
  endpoint: process.env.B2_ENDPOINT,
  region: process.env.B2_REGION,
  credentials: {
    accessKeyId: process.env.B2_KEY_ID,
    secretAccessKey: process.env.B2_APPLICATION_KEY
  }
});

/* =========================================
   RÉPONSES
========================================= */

function jsonError(message, status = 400) {
  return NextResponse.json(
    { success: false, error: message },
    { status }
  );
}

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
  } catch {
    try {
      return JSON.parse(jsonrepair(cleaned));
    } catch {
      throw new Error("Réponse Gemini invalide ou incomplète.");
    }
  }
}

/* =========================================
   GEMINI : UNE REQUÊTE COURTE PAR ÉTAPE
========================================= */

async function callGemini(apiKey, parts, options = {}) {
  let lastError = "Gemini n'a pas répondu.";

  for (const model of MODELS) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 22000);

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
            contents: [{ role: "user", parts }],
            generationConfig: {
              temperature: options.temperature ?? 0.2,
              maxOutputTokens: options.maxOutputTokens ?? 4096,
              responseMimeType: "application/json"
            }
          }),
          signal: controller.signal
        }
      );

      const data = await response.json();

      if (!response.ok) {
        lastError = data.error?.message || "Erreur Gemini.";

        if ([429, 500, 503].includes(response.status)) {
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
        throw new Error("La réponse Gemini a été coupée. Réessaie.");
      }

      const raw = candidate.content?.parts
        ?.map(part => part.text || "")
        .join("\n")
        .trim();

      if (!raw) {
        lastError = "Réponse Gemini vide.";
        continue;
      }

      return extractJson(raw);

    } catch (error) {
      lastError = error.name === "AbortError"
        ? "Gemini met trop de temps à répondre."
        : error.message;

      if (
        error.name === "AbortError" ||
        !/429|500|503|temporarily|unavailable/i.test(lastError)
      ) {
        if (error.name === "AbortError") continue;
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
    return { error: jsonError("Session invalide. Reconnecte-toi.", 401) };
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
   BACKBLAZE
========================================= */

function checkBackblazeConfiguration() {
  const required = [
    "B2_ENDPOINT",
    "B2_REGION",
    "B2_KEY_ID",
    "B2_APPLICATION_KEY",
    "B2_BUCKET"
  ];

  const missing = required.filter(key => !process.env[key]);

  if (missing.length) {
    throw new Error(
      `Configuration Backblaze incomplète : ${missing.join(", ")}`
    );
  }
}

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
    throw new Error("Impossible de lire le PDF sur Backblaze.");
  }

  const buffer = Buffer.from(
    await result.Body.transformToByteArray()
  );

  if (
    !buffer.length ||
    buffer.subarray(0, 4).toString() !== "%PDF"
  ) {
    throw new Error("Le fichier de référence n'est pas un PDF valide.");
  }

  return buffer;
}

/* =========================================
   DOCUMENTS PDF ET POWERPOINT
========================================= */

function getCourseExtension(url, title) {
  const titleMatch = String(title || "").match(/\.([a-z0-9]+)$/i);

  if (titleMatch) return titleMatch[1].toLowerCase();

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

async function downloadCourse(url, title) {
  let buffer;

  if (/^b2:\/\//i.test(url || "")) {
    const storageKey = url.replace(/^b2:\/\//i, "");

    if (
      !storageKey.startsWith("courses/") ||
      storageKey.includes("..")
    ) {
      throw new Error(`Clé Backblaze invalide pour ${title}.`);
    }

    checkBackblazeConfiguration();

    const result = await b2.send(
      new GetObjectCommand({
        Bucket: process.env.B2_BUCKET,
        Key: storageKey
      })
    );

    if (!result.Body) {
      throw new Error(`Impossible de lire ${title} sur Backblaze.`);
    }

    buffer = Buffer.from(
      await result.Body.transformToByteArray()
    );

  } else if (/^https:\/\//i.test(url || "")) {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      throw new Error(`Téléchargement impossible : ${title}.`);
    }

    buffer = Buffer.from(await response.arrayBuffer());

  } else {
    throw new Error(`Lien invalide pour ${title}.`);
  }

  if (!buffer.length) {
    throw new Error(`Le document ${title} est vide.`);
  }

  if (buffer.length > MAX_FILE_BYTES) {
    throw new Error(`${title} dépasse la limite de 15 Mo.`);
  }

  return buffer;
}

async function readCourseDocument(url, title) {
  const buffer = await downloadCourse(url, title);
  const extension = getCourseExtension(url, title);

  const signature = buffer.subarray(0, 8).toString("hex").toLowerCase();

  if (
    extension === "pdf" ||
    buffer.subarray(0, 4).toString() === "%PDF"
  ) {
    if (buffer.subarray(0, 4).toString() !== "%PDF") {
      throw new Error(`PDF invalide : ${title}.`);
    }

    return { type: "pdf", buffer };
  }

  const oldFormats = ["ppt", "pps", "pot"];

  if (
    oldFormats.includes(extension) ||
    signature.startsWith("d0cf11e0a1b11ae1")
  ) {
    const markdown = await readOldPpt(new Uint8Array(buffer));
    const text = String(markdown || "").trim();

    if (!text) throw new Error(`Aucun texte trouvé dans ${title}.`);
    if (text.length > MAX_TEXT_PER_DOCUMENT) {
      throw new Error(`${title} contient trop de texte.`);
    }

    return { type: "powerpoint", text };
  }

  const newFormats = [
    "pptx", "pptm", "ppsx", "ppsm", "potx", "potm"
  ];

  if (
    newFormats.includes(extension) ||
    buffer.subarray(0, 2).toString() === "PK"
  ) {
    const markdown = await readPptx(new Uint8Array(buffer));
    const text = String(markdown || "").trim();

    if (!text) throw new Error(`Aucun texte trouvé dans ${title}.`);
    if (text.length > MAX_TEXT_PER_DOCUMENT) {
      throw new Error(`${title} contient trop de texte.`);
    }

    return { type: "powerpoint", text };
  }

  throw new Error(
    `Format non reconnu pour ${title}. Utilise un PDF ou un PowerPoint.`
  );
}

/* =========================================
   VÉRIFICATION D'UN EXAMEN
========================================= */

function validateExam(exam) {
  if (
    !exam ||
    typeof exam !== "object" ||
    !Array.isArray(exam.questions) ||
    exam.questions.length === 0
  ) {
    throw new Error("L'examen généré est incomplet.");
  }

  for (const question of exam.questions) {
    if (
      !question ||
      typeof question.question !== "string" ||
      !question.question.trim()
    ) {
      throw new Error("Une question générée est incomplète.");
    }
  }

  return exam;
}

/* =========================================
   RÉCUPÉRER UN JOB
========================================= */

async function getJob(admin, jobId, userId) {
  if (!jobId) throw new Error("Identifiant de génération manquant.");

  const { data: job, error } = await admin
    .from("exam_generation_jobs")
    .select("*")
    .eq("id", jobId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  if (!job) throw new Error("Génération introuvable.");

  return job;
}

/* =========================================
   POST
========================================= */

export async function POST(request) {
  try {
    const auth = await authenticate(request);
    if (auth.error) return auth.error;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return jsonError("GEMINI_API_KEY est absente de Vercel.", 500);
    }

    const body = await request.json();

    const action = String(body.action || "");
    const subjectId = String(body.subjectId || "");

    /* =====================================
       CONFIGURER LE MODÈLE
    ===================================== */

    if (action === "configure") {
      if (!auth.isAdmin) {
        return jsonError("Réservé à l'administrateur.", 403);
      }

      if (!subjectId) return jsonError("Sélectionne une matière.");

      const storageKey = String(body.storageKey || "");
      const referenceName = String(
        body.referenceName || "sujet-reference.pdf"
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
      if (!subject) return jsonError("Matière introuvable.", 404);

      const referenceBytes = await readPdfFromBackblaze(storageKey);

      const prompt = `Analyse ce sujet universitaire UNIQUEMENT pour identifier sa présentation et sa structure.

Ne reprends aucune question, réponse, notion scientifique ou donnée de fond.

Retourne un JSON avec :
{
"type_epreuve":"",
"duree":null,
"bareme":null,
"consignes_generales":[],
"sections":[
{"ordre":1,"intitule":"","type_questions":"","nombre_questions":0,"points":null,"sous_structure":""}
],
"types_questions":[],
"presentation":"",
"regles_de_mise_en_page":[],
"elements_variables_a_conserver":[],
"resume_format":""
}

Si une information est inconnue, utilise null.`;

      const profile = await callGemini(
        apiKey,
        [
          { text: prompt },
          {
            inlineData: {
              mimeType: "application/pdf",
              data: referenceBytes.toString("base64")
            }
          }
        ],
        { temperature: 0.1, maxOutputTokens: 3000 }
      );

      const safeName = referenceName.replace(
        /[^a-zA-Z0-9._-]/g,
        "_"
      );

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
        message: `Modèle enregistré pour ${subject.nom}.`
      });
    }

    /* =====================================
       DÉMARRER UNE GÉNÉRATION
    ===================================== */

    if (action === "start") {
      if (!subjectId) return jsonError("Sélectionne une matière.");

      const count = Math.max(
        1,
        Math.min(5, Number(body.count) || 1)
      );

      const { data: template, error: templateError } = await auth.admin
        .from("exam_templates")
        .select("format_profile,subject_name")
        .eq("subject_id", subjectId)
        .maybeSingle();

      if (templateError) throw templateError;

      if (!template?.format_profile) {
        return jsonError(
          "Aucun modèle d'examen n'a été configuré pour cette matière.",
          404
        );
      }

      const { data: subject, error: subjectError } = await auth.admin
        .from("matieres")
        .select("id,nom,universite,filiere,niveau,semestre")
        .eq("id", subjectId)
        .maybeSingle();

      if (subjectError) throw subjectError;
      if (!subject) return jsonError("Matière introuvable.", 404);

      const { data: courses, error: coursesError } = await auth.admin
        .from("cours")
        .select("id,titre,url,pdf_url")
        .eq("matiere_id", subjectId)
        .order("created_at", { ascending: true });

      if (coursesError) throw coursesError;

      const documents = (courses || [])
        .filter(course => course.pdf_url || course.url)
        .map(course => ({
          id: course.id,
          title: course.titre || "Cours sans titre",
          url: course.pdf_url || course.url
        }));

      if (!documents.length) {
        return jsonError("Aucun cours publié dans cette matière.");
      }

      if (documents.length > MAX_DOCUMENTS) {
        return jsonError(
          `La matière contient ${documents.length} documents. Maximum : ${MAX_DOCUMENTS}.`
        );
      }

      const { data: job, error: jobError } = await auth.admin
        .from("exam_generation_jobs")
        .insert({
          user_id: auth.user.id,
          subject_id: subjectId,
          subject_name: subject.nom,
          requested_count: count,
          status: "processing",
          documents,
          summaries: [],
          exams: []
        })
        .select("id")
        .single();

      if (jobError) throw jobError;

      return NextResponse.json({
        success: true,
        jobId: job.id,
        totalDocuments: documents.length,
        processedDocuments: 0,
        status: "processing",
        message: `Génération démarrée : ${documents.length} documents à analyser.`
      });
    }

    /* =====================================
       TRAITER UN DOCUMENT
    ===================================== */

    if (action === "process") {
      const job = await getJob(
        auth.admin,
        body.jobId,
        auth.user.id
      );

      if (job.status === "error") {
        return jsonError(job.error || "La génération a échoué.");
      }

      const documents = Array.isArray(job.documents)
        ? job.documents
        : [];

      const summaries = Array.isArray(job.summaries)
        ? job.summaries
        : [];

      if (summaries.length >= documents.length) {
        return NextResponse.json({
          success: true,
          done: true,
          processedDocuments: summaries.length,
          totalDocuments: documents.length,
          message: "Tous les documents ont été analysés."
        });
      }

      const document = documents[summaries.length];

      try {
        const content = await readCourseDocument(
          document.url,
          document.title
        );

        const prompt = `Tu es un professeur de médecine chargé de préparer des examens universitaires.

Analyse le cours fourni et produis une synthèse scientifique fiable et structurée.

Consignes :
- Extrais les notions réellement présentes dans le document.
- Conserve les définitions, classifications, mécanismes, signes cliniques, diagnostics, traitements et points importants lorsqu'ils existent.
- Ne complète pas avec des informations inventées.
- Repère les notions qui peuvent faire l'objet de questions d'examen.
- Sois précis et pédagogique.
- Ne dépasse pas environ 1800 mots.

Retourne uniquement ce JSON :
{
"title":"${String(document.title).replace(/"/g, "'")}",
"summary":"Synthèse structurée du cours",
"key_points":["point important"],
"possible_questions":["notion pouvant être évaluée"]
}`;

        const parts = [{ text: prompt }];

        if (content.type === "pdf") {
          parts.push({
            inlineData: {
              mimeType: "application/pdf",
              data: content.buffer.toString("base64")
            }
          });
        } else {
          parts.push({
            text: `CONTENU DU POWERPOINT :\n${content.text}`
          });
        }

        const result = await callGemini(apiKey, parts, {
          temperature: 0.15,
          maxOutputTokens: 3500
        });

        if (!result.summary) {
          throw new Error(`Synthèse vide pour ${document.title}.`);
        }

        const summary = {
          title: document.title,
          summary: String(result.summary).slice(0, MAX_SUMMARY_LENGTH),
          key_points: Array.isArray(result.key_points)
            ? result.key_points.slice(0, 30)
            : [],
          possible_questions: Array.isArray(result.possible_questions)
            ? result.possible_questions.slice(0, 30)
            : []
        };

        const updatedSummaries = [...summaries, summary];

        const { error: updateError } = await auth.admin
          .from("exam_generation_jobs")
          .update({
            summaries: updatedSummaries,
            updated_at: new Date().toISOString()
          })
          .eq("id", job.id)
          .eq("user_id", auth.user.id);

        if (updateError) throw updateError;

        return NextResponse.json({
          success: true,
          done: updatedSummaries.length >= documents.length,
          processedDocuments: updatedSummaries.length,
          totalDocuments: documents.length,
          currentDocument: document.title,
          message: `Document ${updatedSummaries.length}/${documents.length} analysé.`
        });

      } catch (error) {
        await auth.admin
          .from("exam_generation_jobs")
          .update({
            status: "error",
            error: error.message,
            updated_at: new Date().toISOString()
          })
          .eq("id", job.id);

        throw error;
      }
    }

    /* =====================================
       GÉNÉRER UN EXAMEN À LA FOIS
    ===================================== */

    if (action === "generate_next") {
      const job = await getJob(
        auth.admin,
        body.jobId,
        auth.user.id
      );

      const documents = Array.isArray(job.documents)
        ? job.documents
        : [];

      const summaries = Array.isArray(job.summaries)
        ? job.summaries
        : [];

      const exams = Array.isArray(job.exams)
        ? job.exams
        : [];

      if (summaries.length !== documents.length) {
        return jsonError(
          "Tous les documents doivent être analysés avant la génération."
        );
      }

      if (exams.length >= job.requested_count) {
        return NextResponse.json({
          success: true,
          done: true,
          exams,
          generatedCount: exams.length,
          requestedCount: job.requested_count,
          message: "Tous les examens sont prêts."
        });
      }

      const { data: template, error: templateError } = await auth.admin
        .from("exam_templates")
        .select("format_profile")
        .eq("subject_id", job.subject_id)
        .maybeSingle();

      if (templateError) throw templateError;

      if (!template?.format_profile) {
        throw new Error("Le modèle de présentation est introuvable.");
      }

      const { data: subject, error: subjectError } = await auth.admin
        .from("matieres")
        .select("id,nom,universite,filiere,niveau,semestre")
        .eq("id", job.subject_id)
        .maybeSingle();

      if (subjectError) throw subjectError;
      if (!subject) throw new Error("Matière introuvable.");

      const { data: previous } = await auth.admin
        .from("generated_exams")
        .select("content,created_at")
        .eq("subject_id", job.subject_id)
        .order("created_at", { ascending: false })
        .limit(8);

      const previousStems = (previous || [])
        .flatMap(row =>
          (row.content?.questions || [])
            .map(question => question.question || question.enonce || "")
        )
        .filter(Boolean)
        .slice(0, 80);

      const examNumber = exams.length + 1;

      const prompt = `Tu es un jury universitaire expérimenté de la FMPOS.

Crée UN SEUL examen blanc inédit pour la matière « ${subject.nom} ».

NIVEAU : ${subject.niveau || "Non précisé"}
FILIÈRE : ${subject.filiere || "Non précisée"}
UNIVERSITÉ : ${subject.universite || "Non précisée"}

C'est l'examen numéro ${examNumber} sur ${job.requested_count}.

MODÈLE DE PRÉSENTATION :
${JSON.stringify(template.format_profile)}

SOURCE SCIENTIFIQUE :
Voici les synthèses des cours publiés dans cette matière :
${JSON.stringify(summaries)}

Utilise exclusivement ces contenus scientifiques.
Répartis les questions sur les différents cours.
N'invente aucune notion absente des documents.
Respecte le niveau universitaire.

ANTI-RÉPÉTITION :
Ne reprends pas ces anciennes questions :
${JSON.stringify(previousStems)}

EXIGENCES :
- Questions scientifiquement exactes et sans ambiguïté.
- Corrigé détaillé et fidèle aux cours.
- Respect de la structure du modèle.
- Questions réparties entre les chapitres.
- L'examen doit être différent des précédents.

FORMAT JSON :
{
  "exams": [
    {
      "title": "Examen blanc ${examNumber}",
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

Retourne exactement un examen dans le tableau exams.
Retourne uniquement du JSON valide.`;

      const generated = await callGemini(
        apiKey,
        [{ text: prompt }],
        {
          temperature: 0.35,
          maxOutputTokens: 7000
        }
      );

      if (!Array.isArray(generated.exams) || generated.exams.length !== 1) {
        throw new Error("Gemini n'a pas retourné exactement un examen.");
      }

      const exam = validateExam(generated.exams[0]);

      const record = {
        subject_id: job.subject_id,
        subject_name: subject.nom,
        user_id: auth.user.id,
        title: exam.title || `Examen blanc ${examNumber} — ${subject.nom}`,
        exam_number: examNumber,
        content: exam
      };

      const { error: saveError } = await auth.admin
        .from("generated_exams")
        .insert(record);

      if (saveError) throw saveError;

      const updatedExams = [...exams, exam];
      const done = updatedExams.length >= job.requested_count;

      const { error: updateError } = await auth.admin
        .from("exam_generation_jobs")
        .update({
          exams: updatedExams,
          status: done ? "completed" : "generating",
          updated_at: new Date().toISOString()
        })
        .eq("id", job.id)
        .eq("user_id", auth.user.id);

      if (updateError) throw updateError;

      return NextResponse.json({
        success: true,
        done,
        exams: updatedExams,
        generatedCount: updatedExams.length,
        requestedCount: job.requested_count,
        message: done
          ? "Tous les examens ont été générés et sauvegardés."
          : `Examen ${updatedExams.length}/${job.requested_count} généré.`
      });
    }

    /* =====================================
       CONSULTER LA PROGRESSION
    ===================================== */

    if (action === "status") {
      const job = await getJob(
        auth.admin,
        body.jobId,
        auth.user.id
      );

      return NextResponse.json({
        success: true,
        status: job.status,
        processedDocuments: Array.isArray(job.summaries)
          ? job.summaries.length
          : 0,
        totalDocuments: Array.isArray(job.documents)
          ? job.documents.length
          : 0,
        generatedCount: Array.isArray(job.exams)
          ? job.exams.length
          : 0,
        requestedCount: job.requested_count,
        exams: job.exams || [],
        error: job.error
      });
    }

    return jsonError("Action inconnue.");

  } catch (error) {
    console.error("ERREUR GÉNÉRATEUR EXAMENS :", error);

    return jsonError(
      error.message || "Erreur pendant la génération.",
      500
    );
  }
         }
