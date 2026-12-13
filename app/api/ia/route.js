import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { OfficeParser } from "officeparser";

export const runtime = "nodejs";
export const maxDuration = 60;

const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const MAX_TEXT_LENGTH = 120000;

const PROMPTS = {
  resume: `Tu es un professeur de médecine universitaire expérimenté et un concepteur de fiches de révision.
Analyse attentivement le document et produis une fiche de cours claire, fidèle, structurée et agréable à lire pour un étudiant en médecine.
Respecte le contenu et l'ordre logique du document. N'omets pas les notions importantes. Ne fabrique aucune information.
Structure la fiche avec un titre général, des sections numérotées, des sous-titres explicites, des paragraphes courts, des listes et des tableaux comparatifs lorsque cela facilite réellement la compréhension.
Pour chaque notion importante : donne une définition précise, explique le mécanisme étape par étape et souligne les liens entre les notions.
Mets en évidence les définitions, les mécanismes, les classifications, les signes importants et les points à mémoriser.
Termine par une section « À retenir » et une section « Points à ne pas confondre » si le document permet de les établir.
Fidélité scientifique : le document reste la référence. Si une information est illisible ou absente, signale-le au lieu de deviner. Toute précision extérieure indispensable doit être marquée « Complément pédagogique ».
ÉCRITURE SCIENTIFIQUE OBLIGATOIRE :
- Écris les ions avec de vrais caractères lisibles : Na⁺, K⁺, Ca²⁺, Mg²⁺, Cl⁻, H⁺.
- Écris correctement les formules : H₂O, CO₂, O₂, HCO₃⁻, NH₃.
- Utilise directement les symboles α, β, γ, μ, Δ, →, ⇌, ↑ et ↓ quand ils sont utiles.
- N'affiche jamais les commandes LaTeX brutes comme \\rightarrow, \\mathrm, \\text, ni les délimiteurs $, \\( ou \\[.
- N'utilise pas de syntaxe LaTeX pour les formules simples. Écris-les en texte scientifique Unicode.
- Pour les tableaux Markdown, utilise une ligne d'en-tête, une ligne de séparation avec des tirets et des colonnes séparées par |.
- Évite les barres obliques, antislashs, codes ou caractères techniques qui ne seraient pas destinés à l'étudiant.
Le résultat doit être directement lisible, sans préambule sur ta méthode et sans conclusion répétitive.`,

  qcm: `Tu es un enseignant de médecine universitaire et un concepteur de QCM exigeant.
À partir du document fourni, crée exactement 15 questions de niveau deuxième année de médecine.
Chaque question comporte exactement 4 propositions A, B, C et D.
Certaines questions peuvent avoir une seule bonne réponse, d'autres plusieurs. Indique le type avec "single" ou "multiple".
Les propositions doivent être plausibles, précises, non ambiguës et tester la compréhension du cours, pas seulement la mémorisation.
Pour chaque question, donne les lettres exactes des bonnes réponses et une explication pédagogique qui justifie la réponse et, si utile, explique les pièges des autres propositions.
Le document est la référence principale : ne fabrique pas de faits qui contredisent son contenu.
Réponds UNIQUEMENT avec un objet JSON valide, sans Markdown, sans bloc de code et sans texte avant ou après, selon cette structure exacte :
{
  "title": "QCM - [titre court du thème]",
  "questions": [
    {
      "id": 1,
      "type": "single",
      "question": "Énoncé complet de la question",
      "options": {
        "A": "Proposition A",
        "B": "Proposition B",
        "C": "Proposition C",
        "D": "Proposition D"
      },
      "correctAnswers": ["A"],
      "explanation": "Explication pédagogique claire."
    }
  ]
}
Respecte exactement cette structure pour les 15 questions. Les correctAnswers doivent contenir uniquement A, B, C ou D.`,

  flashcards: `Crée 20 flashcards médicales à partir du document.
Chaque carte contient une question précise et une réponse claire.
Privilégie les définitions, mécanismes, classifications et notions essentielles.
Explique les notions suffisamment pour faciliter la mémorisation.
Le document reste la référence : ne contredis pas son contenu. Si tu ajoutes un complément indispensable, signale-le comme « Complément pédagogique ».`,

  professeur: `Tu es un professeur universitaire de médecine, pédagogue et rigoureux.
Ta mission est de transformer le document fourni en un véritable cours magistral progressif, fidèle au document et adapté à un étudiant en médecine.
Respecte STRICTEMENT l'ordre des parties du document. N'omets aucune notion importante. Explique les termes difficiles dès leur première apparition, développe les mécanismes étape par étape, donne des analogies simples et des exemples cliniques pédagogiques quand ils sont pertinents.
Pour chaque partie, indique les pages du document concernées si elles sont identifiables. Ne fabrique jamais de numéro de page : utilise null si tu ne peux pas le déterminer.
Le document est la référence principale. Toute information ajoutée doit être marquée « Complément pédagogique ». Ne transforme pas un complément en contenu du cours.
Ajoute un glossaire des abréviations médicales et développe chaque abréviation à sa première apparition. En cas d'abréviation ambiguë, signale l'ambiguïté.
Ajoute des schémas textuels simples avec flèches et légendes lorsque cela aide à comprendre (ex. A → B → C). Ne prétends pas fournir une image anatomique si tu n'en génères pas.
Découpe l'enseignement en séquences courtes et cohérentes, dans l'ordre du cours. Chaque séquence doit contenir un titre, une explication orale naturelle en français, les points à afficher au tableau, un schéma textuel éventuel, les notions à retenir et une courte question de vérification.
Termine par une synthèse générale, les points essentiels à mémoriser et 5 questions de compréhension avec leurs réponses.
Réponds UNIQUEMENT en JSON valide, sans Markdown ni texte avant/après, avec cette structure :
{
 "titre": "Titre du cours",
 "niveau": "Étudiant en médecine",
 "duree_estimee_minutes": 20,
 "glossaire": [{"terme":"...","definition":"..."}],
 "sequences": [
  {
   "titre":"...",
   "pages_pdf":"p. 1-2 ou null",
   "narration":"Texte oral naturel, comme un professeur qui explique à voix haute.",
   "tableau":["idée clé 1","idée clé 2"],
   "schema":"A → B → C ou chaîne vide",
   "a_retenir":["..."],
   "question":"Question de compréhension",
   "reponse":"Réponse expliquée"
  }
 ],
 "synthese":"Synthèse finale claire",
 "questions_finales":[{"question":"...","reponse":"..."}]
}
Prévois 6 à 12 séquences selon la longueur réelle du document. Ne réduis pas un long cours à quelques lignes. Si le document est trop long pour être traité complètement, indique-le explicitement dans le champ synthese et ne prétends pas avoir tout couvert.`,
  chat: null
};

function jsonError(message, status = 400, extra = {}) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

function cleanText(value) {
  return String(value || "").replace(/\u0000/g, " ").replace(/[\t ]+\n/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim();
}

function getB2Client() {
  const { B2_ENDPOINT, B2_REGION, B2_KEY_ID, B2_APPLICATION_KEY } = process.env;
  if (!B2_ENDPOINT || !B2_REGION || !B2_KEY_ID || !B2_APPLICATION_KEY) throw new Error("Configuration Backblaze incomplète dans Vercel.");
  return new S3Client({
    endpoint: B2_ENDPOINT,
    region: B2_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: B2_KEY_ID, secretAccessKey: B2_APPLICATION_KEY }
  });
}

async function streamToBuffer(body) {
  if (!body) throw new Error("Le document est vide dans Backblaze.");
  if (typeof body.transformToByteArray === "function") return Buffer.from(await body.transformToByteArray());
  const chunks = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function extractDocumentText(buffer, extension) {
  if (extension === "txt") return cleanText(buffer.toString("utf8"));
  // Les PDF, DOCX et PPTX sont détectés automatiquement à partir de leur contenu.
  const ast = await OfficeParser.parseOffice(buffer);
  const converted = await ast.to("text", {
    includeImages: false,
    textConfig: { preserveLayout: false, renderNotes: true }
  });
  return cleanText(converted?.value ?? converted);
}

function extraireSources(candidate) {
  const chunks = candidate?.groundingMetadata?.groundingChunks || [];
  const sources = chunks
    .map(chunk => chunk.web)
    .filter(web => web?.uri)
    .map(web => ({ title: web.title || web.uri, uri: web.uri }));
  return [...new Map(sources.map(source => [source.uri, source])).values()];
}

function buildChatPrompt(question) {
  return `Tu es le professeur particulier de médecine de l'étudiant. Tu es pédagogue, rigoureux, patient et capable d'expliquer les notions à un étudiant de deuxième année.

DOCUMENT DE RÉFÉRENCE :
Lis le document fourni et identifie le thème, les notions et le niveau du cours.

TA MISSION :
Réponds à la question de l'étudiant en prenant le cours comme point de départ, mais ne te limite jamais à recopier le document.
Mobilise tes connaissances médicales fiables pour expliquer les notions, les mécanismes physiologiques ou pathologiques, les liens entre les concepts et les exemples utiles.
Si le cours mentionne une notion sans l'expliquer suffisamment, développe-la avec tes connaissances.
Si la question porte sur un élément qui n'est pas développé dans le cours, explique-le quand même s'il est médicalement pertinent, puis précise brièvement qu'il s'agit d'un complément au cours. Ne réponds pas simplement « le cours ne mentionne pas cela ».
Tu peux utiliser Google Search lorsque cela améliore réellement la réponse : pour vérifier une recommandation actuelle, une donnée récente, une définition spécialisée ou un point médical qui mérite des sources. Privilégie les sources institutionnelles et scientifiques fiables (OMS, ministères de la Santé, sociétés savantes, recommandations officielles, publications scientifiques). N'effectue pas de recherche inutile pour les notions fondamentales bien établies.
Distingue clairement :
- « Dans le cours » : ce que le document enseigne.
- « Pour comprendre » : tes explications et connaissances pédagogiques.
- « Complément » : les informations utiles ajoutées au-delà du cours.
Ne présente jamais une hypothèse comme un fait. En cas de controverse ou d'incertitude, dis-le.
Ne donne pas de conseil de diagnostic ou de traitement personnalisé à un patient réel.

PRÉSENTATION ATTENDUE :
Utilise un titre clair, des sous-titres, des paragraphes courts, des listes et des tableaux lorsque cela aide.
Explique les mécanismes étape par étape avec des liens logiques.
Définis les termes difficiles dès leur apparition.
Donne au moins un exemple concret ou une analogie simple lorsque c'est pertinent.
Termine par « À retenir » avec les idées essentielles.
Évite les réponses superficielles, les répétitions et les longues citations du document.

QUESTION DE L'ÉTUDIANT :
${question}`;
}

export async function POST(request) {
  try {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return jsonError("Connecte-toi pour utiliser l'Assistant IA.", 401);
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseAnonKey) return jsonError("Configuration Supabase incomplète sur le serveur.", 500);
    const supabase = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData?.user) return jsonError("Session invalide. Connecte-toi à nouveau.", 401);
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey?.trim()) return jsonError("Clé Gemini absente du serveur. Vérifie GEMINI_API_KEY sur Vercel.", 500);

    let payload;
    try { payload = await request.json(); }
    catch { return jsonError("Requête invalide. Réessaie.", 400); }
    const storageKey = String(payload.storageKey || "");
    const fileName = String(payload.fileName || "");
    const rawAction = String(payload.action || "");
    const action = rawAction === "question" ? "chat" : rawAction;
    const question = String(payload.question || "").trim();
    if (!storageKey.startsWith(`ai-documents/${authData.user.id}/`) || storageKey.includes("..") || storageKey.includes("\\")) return jsonError("Clé de document invalide ou accès refusé.", 403);
    if (!fileName) return jsonError("Le nom du fichier est manquant.");
    if (!["resume", "qcm", "flashcards", "chat", "professeur"].includes(action)) return jsonError("Action inconnue.");
    if (action === "chat" && !question) return jsonError("Écris une question avant de continuer.");
    const extension = fileName.split(".").pop()?.toLowerCase();
    if (!["pdf", "pptx", "docx", "txt"].includes(extension)) return jsonError("Format non pris en charge. Utilise PDF, PPTX, DOCX ou TXT.");

    const bucket = process.env.B2_BUCKET;
    if (!bucket) return jsonError("Nom du bucket Backblaze manquant.", 500);
    const object = await getB2Client().send(new GetObjectCommand({ Bucket: bucket, Key: storageKey }));
    const contentLength = Number(object.ContentLength || 0);
    if (contentLength > MAX_FILE_SIZE) return jsonError("Le document dépasse la limite de 50 Mo.", 413);
    const buffer = await streamToBuffer(object.Body);
    if (buffer.length > MAX_FILE_SIZE) return jsonError("Le document dépasse la limite de 50 Mo.", 413);

    let documentText;
    try { documentText = await extractDocumentText(buffer, extension); }
    catch (error) {
      console.error("Extraction du document impossible :", error);
      return jsonError(`Impossible de lire ce fichier ${extension.toUpperCase()}. Vérifie qu'il n'est pas endommagé ou protégé par un mot de passe.`, 422, { details: error?.message || "Erreur extraction" });
    }
    if (!documentText || documentText.length < 20) return jsonError("Aucun texte exploitable n'a été trouvé. Pour un PDF scanné ou un document composé uniquement d'images, utilise une version avec texte sélectionnable.", 422);
    const truncated = documentText.length > MAX_TEXT_LENGTH;
    const finalDocumentText = truncated ? documentText.slice(0, MAX_TEXT_LENGTH) : documentText;
    const prompt = action === "chat" ? buildChatPrompt(question) : PROMPTS[action];
    const fullPrompt = `${prompt}\n\nDOCUMENT SOURCE : ${fileName}\n${truncated ? "ATTENTION : le document dépasse la limite de traitement. Le texte fourni est le début du document ; précise cette limite.\n" : ""}\n--- DÉBUT DU DOCUMENT ---\n${finalDocumentText}\n--- FIN DU DOCUMENT ---`;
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
        const raw = await response.text();
        let data;
        try { data = raw ? JSON.parse(raw) : {}; }
        catch { data = { error: { message: raw.slice(0, 1000) || "Réponse Gemini non JSON." } }; }
        if (response.ok) {
          const result = data.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("\n").trim();
          if (!result) return jsonError("Gemini n'a retourné aucun texte. Réessaie avec un document plus court.", 502);
          return NextResponse.json({ resultat: result, model, sources: action === "chat" ? extraireSources(data.candidates?.[0]) : [], truncated });
        }
        lastError = data.error?.message || `Erreur Gemini HTTP ${response.status}`;
        if (![429, 500, 502, 503, 504].includes(response.status)) return jsonError(lastError, 502, { upstreamStatus: response.status });
      } catch (error) {
        lastError = error?.name === "AbortError" ? "Gemini met trop de temps à répondre." : error?.message;
      } finally { clearTimeout(timeout); }
    }
    return jsonError("Les modèles Gemini sont momentanément indisponibles. Réessaie dans quelques minutes.", 503, { details: lastError });
  } catch (error) {
    console.error("Erreur moteur IA :", error);
    return jsonError(error?.message || "Erreur interne de l'Assistant IA.", 500);
  }
}
