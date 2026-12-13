import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { OfficeParser } from "officeparser";

export const runtime = "nodejs";
export const maxDuration = 60;

const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const MAX_TEXT_LENGTH = 120000;

const PROMPTS = {
  resume: `Tu es un professeur de médecine universitaire expérimenté et un concepteur de fiches de révision.
Analyse attentivement le document fourni et produis une fiche de cours claire, fidèle, structurée et agréable à lire pour un étudiant en médecine.
Respecte le contenu et l'ordre logique du document. N'omets pas les notions importantes. Ne fabrique aucune information.
Structure la fiche avec un titre général, des sections numérotées, des sous-titres explicites, des paragraphes courts, des listes et des tableaux comparatifs lorsque cela facilite réellement la compréhension.
Pour chaque notion importante : donne une définition précise, explique le mécanisme étape par étape et souligne les liens entre les notions.
Mets en évidence les définitions, les mécanismes, les classifications, les signes importants et les points à mémoriser.
Termine par une section « À retenir » et une section « Points à ne pas confondre » si le document permet de les établir.
Fidélité scientifique : le document reste la référence. Si une information est illisible ou absente, signale-le au lieu de deviner. Toute précision extérieure indispensable doit être marquée « Complément pédagogique ».
ÉCRITURE SCIENTIFIQUE OBLIGATOIRE : utilise les ions et formules Unicode (Na⁺, K⁺, Ca²⁺, Cl⁻, H₂O, CO₂, O₂, HCO₃⁻), les symboles α, β, γ, μ, Δ, →, ⇌, ↑ et ↓. N'affiche jamais de commandes LaTeX brutes. Le résultat doit être directement lisible, sans préambule sur ta méthode ni conclusion répétitive.`,

  qcm: `Tu es un enseignant de médecine universitaire et un concepteur de QCM exigeant.
À partir du document fourni, crée exactement 25 questions de niveau deuxième année de médecine. Chaque question comporte exactement 4 propositions A, B, C et D. Certaines questions peuvent avoir une seule bonne réponse, d'autres plusieurs. Indique le type avec "single" ou "multiple".
Les propositions doivent être plausibles, précises, non ambiguës et tester la compréhension du cours. Pour chaque question, donne les lettres exactes des bonnes réponses et une explication pédagogique.
Réponds UNIQUEMENT avec un objet JSON valide, sans Markdown ni texte avant ou après, selon cette structure :
{"title":"QCM - [titre court du thème]","questions":[{"id":1,"type":"single","question":"Énoncé","options":{"A":"...","B":"...","C":"...","D":"..."},"correctAnswers":["A"],"explanation":"Explication pédagogique."}]}
Respecte exactement cette structure pour les 15 questions.`,

  flashcards: `Crée 20 flashcards médicales à partir du document fourni. Chaque carte contient une question précise et une réponse claire. Privilégie les définitions, mécanismes, classifications et notions essentielles. Explique suffisamment pour faciliter la mémorisation. Le document reste la référence : ne contredis pas son contenu. Signale tout complément indispensable comme « Complément pédagogique ».`,

  professeur: `Tu es un professeur universitaire de médecine, pédagogue et rigoureux. Transforme le document fourni en un cours magistral progressif, fidèle au document et adapté à un étudiant en médecine.
Respecte STRICTEMENT l'ordre des parties. N'omets aucune notion importante. Explique les termes difficiles dès leur première apparition, développe les mécanismes étape par étape et donne des exemples pédagogiques pertinents.
Pour chaque partie, indique les pages ou diapositives si elles sont identifiables. Ne fabrique jamais de numéro : utilise null si tu ne peux pas le déterminer.
Le document est la référence principale. Toute information ajoutée doit être marquée « Complément pédagogique ».
Découpe l'enseignement en 6 à 12 séquences selon la longueur réelle. Chaque séquence contient un titre, une narration naturelle, les points à afficher au tableau, un schéma textuel éventuel, les notions à retenir, une question et sa réponse.
Termine par une synthèse générale et 5 questions de compréhension avec réponses.
Réponds UNIQUEMENT en JSON valide, sans Markdown ni texte avant/après, avec cette structure :
{"titre":"Titre du cours","niveau":"Étudiant en médecine","duree_estimee_minutes":20,"glossaire":[{"terme":"...","definition":"..."}],"sequences":[{"titre":"...","pages_pdf":"p. 1-2 ou null","narration":"...","tableau":["..."],"schema":"A → B → C","a_retenir":["..."],"question":"...","reponse":"..."}],"synthese":"...","questions_finales":[{"question":"...","reponse":"..."}]}
Si le document est trop long pour être traité complètement, indique-le dans synthese.`,
  chat: null
};

function jsonError(message, status = 400, extra = {}) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

function extractSources(candidate) {
  const chunks = candidate?.groundingMetadata?.groundingChunks || [];
  const sources = chunks.map(chunk => chunk.web).filter(web => web?.uri).map(web => ({
    title: web.title || web.uri,
    uri: web.uri
  }));
  return [...new Map(sources.map(source => [source.uri, source])).values()];
}

function cleanText(value) {
  return String(value || "")
    .replace(/\u0000/g, " ")
    .replace(/[\t ]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

async function extractDocumentText(file, extension) {
  const buffer = Buffer.from(await file.arrayBuffer());
  const options = extension === "txt" ? { fileType: "txt" } : {};
  const ast = await OfficeParser.parseOffice(buffer, options);
  const converted = await ast.to("text", {
    includeImages: false,
    textConfig: { preserveLayout: false, renderNotes: true }
  });
  return cleanText(converted?.value);
}

function buildChatPrompt(question) {
  return `Tu es le professeur particulier de médecine de l'étudiant. Tu es pédagogue, rigoureux, patient et capable d'expliquer les notions à un étudiant en médecine.
Prends le document comme point de départ, mais ne te limite pas à le recopier. Mobilise des connaissances médicales fiables pour expliquer les mécanismes et les liens entre concepts. Si la question porte sur un élément absent du document, explique-le comme complément et indique clairement qu'il s'agit d'un complément au cours.
Distingue « Dans le cours », « Pour comprendre » et « Complément » lorsque c'est utile. Ne présente jamais une hypothèse comme un fait. Ne donne pas de conseil de diagnostic ou de traitement personnalisé à un patient réel.
Présente la réponse avec un titre clair, des sous-titres, des paragraphes courts, des listes ou tableaux si utiles. Explique les mécanismes étape par étape et termine par « À retenir ».
QUESTION DE L'ÉTUDIANT :\n${question}`;
}

export async function POST(request) {
  try {
    const authHeader = request.headers.get("authorization");
    const token = authHeader?.replace(/^Bearer\s+/i, "");
    if (!token) return jsonError("Connecte-toi pour utiliser l'Assistant IA.", 401);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseAnonKey) {
      return jsonError("Configuration Supabase incomplète sur le serveur.", 500);
    }

    const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: authData, error: authError } = await supabaseAuth.auth.getUser(token);
    if (authError || !authData?.user) return jsonError("Session invalide. Connecte-toi à nouveau.", 401);

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey?.trim()) return jsonError("Clé Gemini absente du serveur. Vérifie GEMINI_API_KEY sur Vercel.", 500);

    let formData;
    try {
      formData = await request.formData();
    } catch (error) {
      return jsonError("Le fichier envoyé est trop volumineux ou la requête est invalide. Réduis le fichier à moins de 4 Mo puis réessaie.", 413, { details: error?.message || "FormData invalide" });
    }

    const file = formData.get("fichier");
    const rawAction = String(formData.get("action") || "");
    const action = rawAction === "question" ? "chat" : rawAction;
    const question = String(formData.get("question") || "").trim();

    if (!file || typeof file.arrayBuffer !== "function") return jsonError("Aucun document reçu.");
    if (file.size > MAX_FILE_SIZE) return jsonError("Document trop volumineux. La limite actuelle est de 4 Mo. Compresse le document ou exporte-le en PDF allégé.", 413);
    if (!file.name) return jsonError("Le nom du fichier est manquant.");

    const extension = file.name.split(".").pop()?.toLowerCase();
    const allowedExtensions = ["pdf", "pptx", "docx", "txt"];
    if (!allowedExtensions.includes(extension)) {
      return jsonError("Format non pris en charge. Utilise PDF, PPTX, DOCX ou TXT. Les anciens formats PPT et DOC doivent être convertis en PPTX ou DOCX.");
    }
    if (!["resume", "qcm", "flashcards", "chat", "professeur"].includes(action)) return jsonError("Action inconnue.");
    if (action === "chat" && !question) return jsonError("Écris une question avant de continuer.");

    let documentText;
    try {
      documentText = await extractDocumentText(file, extension);
    } catch (error) {
      console.error("Extraction du document impossible :", error);
      return jsonError(`Impossible de lire ce fichier ${extension.toUpperCase()}. Vérifie qu'il n'est pas endommagé ou protégé par un mot de passe.`, 422, { details: error?.message || "Erreur extraction" });
    }

    if (!documentText || documentText.length < 20) {
      return jsonError("Aucun texte exploitable n'a été trouvé dans le document. Si c'est un PDF scanné ou un PowerPoint composé uniquement d'images, utilise une version avec texte sélectionnable.", 422);
    }

    const truncated = documentText.length > MAX_TEXT_LENGTH;
    const finalDocumentText = truncated ? documentText.slice(0, MAX_TEXT_LENGTH) : documentText;
    const prompt = action === "chat" ? buildChatPrompt(question) : PROMPTS[action];
    const fullPrompt = `${prompt}\n\nDOCUMENT SOURCE : ${file.name}\n${truncated ? "\nATTENTION : le document dépasse la limite de traitement. Le texte ci-dessous est le début du document ; précise cette limite dans le résultat et ne prétends pas avoir analysé les parties absentes.\n" : ""}\n--- DÉBUT DU DOCUMENT ---\n${finalDocumentText}\n--- FIN DU DOCUMENT ---`;

    const body = {
      contents: [{ parts: [{ text: fullPrompt }] }],
      generationConfig: {
        temperature: action === "chat" ? 0.65 : action === "qcm" ? 0.35 : action === "professeur" ? 0.25 : 0.4,
        maxOutputTokens: action === "professeur" ? 16000 : 8192
      }
    };
    if (action === "chat") body.tools = [{ googleSearch: {} }];

    let lastError = null;
    for (const model of MODELS) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);
      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        const rawResponse = await response.text();
        let data;
        try { data = rawResponse ? JSON.parse(rawResponse) : {}; }
        catch { data = { error: { message: rawResponse.slice(0, 1200) || "Réponse Gemini non JSON." } }; }

        if (response.ok) {
          const candidate = data.candidates?.[0];
          const result = candidate?.content?.parts?.map(part => part.text || "").join("\n").trim();
          if (!result) return jsonError("Gemini n'a retourné aucun texte. Réessaie avec un document plus court.", 502);
          return NextResponse.json({ resultat: result, model, sources: action === "chat" ? extractSources(candidate) : [], truncated });
        }

        lastError = data.error?.message || `Erreur Gemini HTTP ${response.status}`;
        if (![429, 500, 502, 503, 504].includes(response.status)) {
          return jsonError(lastError, 502, { upstreamStatus: response.status });
        }
      } catch (error) {
        lastError = error?.name === "AbortError" ? "Gemini met trop de temps à répondre." : error?.message;
      } finally {
        clearTimeout(timeout);
      }
    }

    return jsonError("Les modèles Gemini sont momentanément indisponibles. Réessaie dans quelques minutes.", 503, { details: lastError });
  } catch (error) {
    console.error("Erreur moteur IA :", error);
    return jsonError("Erreur interne de l'Assistant IA.", 500, { details: error?.message || "Erreur inconnue" });
  }
}
