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
  resume: `Tu es un professeur de médecine universitaire et un concepteur de fiches de révision concises.
Analyse attentivement le document et produis un résumé de révision fidèle, scientifiquement exact, clair et facile à lire sur téléphone.
Respecte le contenu et l'ordre logique du document. N'omets pas les notions indispensables, mais élimine les répétitions, les longues descriptions secondaires et les détails qui n'aident pas à comprendre ou mémoriser.
Structure avec un titre, des sections numérotées, des sous-titres courts, des paragraphes courts et des listes synthétiques. Le résumé doit rester un résumé : va à l'essentiel, sans recopier le cours intégralement.
TABLEAUX : utilise un tableau seulement s'il facilite réellement la comparaison ou la mémorisation. Le nombre de colonnes et de lignes dépend des informations du document : n'impose aucune limite fixe. En revanche, résume fortement le contenu de chaque cellule : mots-clés, expressions courtes ou données essentielles, jamais des paragraphes recopiés. Garde uniquement les colonnes utiles au sujet et supprime les répétitions, détails secondaires et formulations longues. Si une cellule devient trop longue, reformule-la en quelques mots ou déplace l'explication nécessaire sous le tableau sous forme de puce. Si le tableau n'apporte pas de vraie valeur, remplace-le par une liste synthétique. Le tableau doit aider à réviser rapidement, pas reproduire le cours.
FORMULES ET CALCULS : écris les équations en caractères scientifiques Unicode lisibles, jamais en LaTeX. Exemple : Volume intracrânien total = volume cérébral + volume sanguin + volume du LCR = constant. Pour une formule, conserve exactement les termes, signes, unités et relations du document. Présente chaque étape d'un calcul sur une ligne distincte : formule → remplacement par les valeurs → résultat avec unité. Vérifie les opérations arithmétiques et les unités avant de donner un résultat. Ne transforme pas une relation théorique en calcul numérique si aucune valeur n'est fournie. Si une donnée manque ou si le document ne permet pas de vérifier un calcul, indique-le clairement au lieu d'inventer.
ÉCRITURE SCIENTIFIQUE : utilise les caractères Unicode Na⁺, K⁺, Ca²⁺, Mg²⁺, Cl⁻, H⁺, H₂O, CO₂, O₂, HCO₃⁻, NH₃, α, β, γ, μ, Δ, →, ⇌, ↑ et ↓. N'affiche jamais $, $$, \( \), \[ \], ni les commandes brutes \text, \mathrm, \rightarrow, \times, etc. N'affiche pas de balises HTML comme <br>.
Mets en évidence les définitions, mécanismes, classifications, signes importants et pièges à mémoriser. Termine par « À retenir » avec 3 à 6 points maximum et « Points à ne pas confondre » seulement si cela apporte quelque chose.
Fidélité scientifique : le document reste la référence. Si une information est illisible, contradictoire ou absente, signale-le au lieu de deviner. Toute précision extérieure indispensable doit être marquée « Complément pédagogique ».
Réponds directement par la fiche, sans préambule sur ta méthode et sans conclusion répétitive.`,

  qcm: `Tu es un enseignant de médecine universitaire et un concepteur de QCM exigeant.
À partir du document fourni, crée EXACTEMENT 25 questions, réparties STRICTEMENT ainsi :
- QUESTIONS 1 À 15 : ÉLECTION. Chaque question comporte exactement UNE bonne réponse. Type JSON : "election". L'étudiant choisit la seule proposition vraie.
- QUESTIONS 16 À 20 : CENSURE. Chaque question comporte exactement UNE proposition fausse parmi quatre propositions. Type JSON : "censure". L'étudiant doit identifier la proposition fausse. Place sa lettre dans falseAnswers (et aussi dans correctAnswers pour compatibilité).
- QUESTIONS 21 À 25 : GROUPAGE. Chaque question comporte quatre propositions indépendantes ; une ou plusieurs peuvent être vraies. Type JSON : "groupage". L'étudiant doit sélectionner toutes les propositions vraies.
Chaque question comporte exactement quatre propositions A, B, C et D.
Respecte l'ordre des catégories : 15 élections, puis 5 censures, puis 5 groupages. Ne remplace aucune catégorie et ne réduis jamais le nombre de questions.
Les questions doivent être précises, plausibles, non ambiguës, de niveau médecine, et couvrir équitablement les notions importantes du document. Évite les répétitions. Les explications doivent justifier les réponses et signaler les pièges utiles.
Écriture scientifique obligatoire : utilise directement les caractères Unicode Na⁺, K⁺, Ca²⁺, Cl⁻, H₂O, CO₂, α, β, Δ, μ, →, ⇌, ↑ et ↓. N'écris aucune commande LaTeX brute (\alpha, \rightarrow, \mathrm, $, \( ou \[).
Le document est la référence principale ; n'invente pas de faits.
Réponds UNIQUEMENT avec un JSON valide, sans Markdown ni texte autour, selon cette structure :
{
  "title": "QCM - [titre du thème]",
  "questions": [
    {
      "id": 1,
      "type": "election",
      "question": "Énoncé",
      "options": {"A": "...", "B": "...", "C": "...", "D": "..."},
      "correctAnswers": ["A"],
      "falseAnswers": [],
      "explanation": "Explication claire"
    }
  ]
}
Pour une censure, type="censure", falseAnswers contient exactement une lettre et correctAnswers contient cette même lettre. Pour une élection, correctAnswers contient exactement une lettre et falseAnswers est vide. Pour un groupage, correctAnswers contient toutes les lettres vraies et falseAnswers est vide. Le tableau questions doit contenir exactement 25 objets.`,

  flashcards: `Tu es un enseignant de médecine et un concepteur de cartes de mémorisation.
Crée exactement 20 flashcards à partir du document fourni.
Chaque carte doit contenir une question courte, précise et autonome, puis une réponse claire, exacte et suffisamment explicative pour apprendre réellement la notion.
Couvre les définitions, mécanismes, classifications, signes, formules et pièges importants. Évite les doublons et les réponses trop vagues.
Écriture scientifique obligatoire : vrais caractères Unicode (Na⁺, K⁺, Ca²⁺, H₂O, CO₂, α, β, μ, →, ↑, ↓). N'affiche jamais de commandes LaTeX brutes ni de code.
Le document reste la référence et ne doit pas être contredit.
Réponds UNIQUEMENT en JSON valide, sans Markdown ni texte avant/après, sous cette forme exacte :
{"title":"Flashcards - [thème]","flashcards":[{"id":1,"question":"Question précise","answer":"Réponse claire et pédagogique"}]}
Fournis exactement 20 cartes.`,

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
  const fileType = extension.toLowerCase().replace(/^\./, "");

  if (fileType === "txt") {
    return cleanText(buffer.toString("utf8"));
  }

  // Préciser le format pour éviter l'échec de détection
  const ast = await OfficeParser.parseOffice(buffer, {
    fileType
  });

  const converted = await ast.to("text", {
    includeImages: false,
    textConfig: {
      preserveLayout: false,
      renderNotes: true
    }
  });

  return cleanText(converted?.value ?? converted);
}


function validateQcmStructure(text) {
  try {
    const cleaned = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    const parsed = JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned);
    const questions = parsed.questions;
    if (!Array.isArray(questions) || questions.length !== 25) return false;
    const counts = { election: 0, censure: 0, groupage: 0 };
    for (const question of questions) {
      const type = String(question.type || "").toLowerCase();
      if (!(type in counts)) return false;
      counts[type] += 1;
      const options = question.options;
      if (!options || Object.keys(options).length !== 4) return false;
      const answers = type === "censure" ? (question.falseAnswers || question.correctAnswers) : question.correctAnswers;
      if (!Array.isArray(answers) || !answers.length) return false;
      if (type === "election" && answers.length !== 1) return false;
      if (type === "censure" && answers.length !== 1) return false;
      if (answers.some(letter => !["A", "B", "C", "D"].includes(String(letter).toUpperCase()))) return false;
    }
    return counts.election === 15 && counts.censure === 5 && counts.groupage === 5;
  } catch { return false; }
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
        maxOutputTokens: action === "professeur" || action === "qcm" ? 16000 : action === "flashcards" ? 9000 : 8192
      }
    };
    if (action === "chat") body.tools = [{ googleSearch: {} }];

    let lastError = null;
    for (const model of MODELS) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), model === MODELS[0] ? 42000 : 12000);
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
          if (action === "qcm" && !validateQcmStructure(result)) {
            lastError = "Le QCM généré ne respecte pas les 25 questions demandées (15 élections, 5 censures et 5 groupages).";
            body.contents[0].parts[0].text += "\n\nIMPORTANT : ta réponse précédente ne respectait pas le format. Recommence entièrement et vérifie avant de répondre : exactement 25 questions, avec exactement 15 type election, 5 type censure et 5 type groupage, 4 options A-D par question. Retourne uniquement le JSON demandé.";
            continue;
          }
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
