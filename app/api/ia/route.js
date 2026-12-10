import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite"
];

const PROMPTS = {
  resume: `Tu es un professeur de médecine universitaire expérimenté et un concepteur de fiches de révision.
Analyse attentivement le PDF et produis une fiche de cours claire, fidèle, structurée et agréable à lire pour un étudiant en médecine.
Respecte le contenu et l'ordre logique du document. N'omets pas les notions importantes. Ne fabrique aucune information.
Structure la fiche avec un titre général, des sections numérotées, des sous-titres explicites, des paragraphes courts, des listes et des tableaux comparatifs lorsque cela facilite réellement la compréhension.
Pour chaque notion importante : donne une définition précise, explique le mécanisme étape par étape et souligne les liens entre les notions.
Mets en évidence les définitions, les mécanismes, les classifications, les signes importants et les points à mémoriser.
Termine par une section « À retenir » et une section « Points à ne pas confondre » si le document permet de les établir.
Fidélité scientifique : le PDF reste la référence. Si une information est illisible ou absente, signale-le au lieu de deviner. Toute précision extérieure indispensable doit être marquée « Complément pédagogique ».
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
À partir du PDF fourni, crée exactement 15 questions de niveau deuxième année de médecine.
Chaque question comporte exactement 4 propositions A, B, C et D.
Certaines questions peuvent avoir une seule bonne réponse, d'autres plusieurs. Indique le type avec "single" ou "multiple".
Les propositions doivent être plausibles, précises, non ambiguës et tester la compréhension du cours, pas seulement la mémorisation.
Pour chaque question, donne les lettres exactes des bonnes réponses et une explication pédagogique qui justifie la réponse et, si utile, explique les pièges des autres propositions.
Le PDF est la référence principale : ne fabrique pas de faits qui contredisent le document.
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

  flashcards: `Crée 20 flashcards médicales à partir du PDF.
Chaque carte contient une question précise et une réponse claire.
Privilégie les définitions, mécanismes, classifications et notions essentielles.
Explique les notions suffisamment pour faciliter la mémorisation.
Le PDF reste la référence : ne contredis pas son contenu. Si tu ajoutes un complément indispensable, signale-le comme « Complément pédagogique ».`,

  professeur: `Tu es un professeur universitaire de médecine, pédagogue et rigoureux.
Ta mission est de transformer le PDF fourni en un véritable cours magistral progressif, fidèle au document et adapté à un étudiant en médecine.
Respecte STRICTEMENT l'ordre des parties du PDF. N'omets aucune notion importante. Explique les termes difficiles dès leur première apparition, développe les mécanismes étape par étape, donne des analogies simples et des exemples cliniques pédagogiques quand ils sont pertinents.
Pour chaque partie, indique les pages PDF concernées si elles sont identifiables. Ne fabrique jamais de numéro de page : utilise null si tu ne peux pas le déterminer.
Le PDF est la référence principale. Toute information ajoutée doit être marquée « Complément pédagogique ». Ne transforme pas un complément en contenu du cours.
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

function extraireSources(candidate) {
  const chunks = candidate?.groundingMetadata?.groundingChunks || [];
  const sources = chunks
    .map(chunk => chunk.web)
    .filter(web => web?.uri)
    .map(web => ({
      title: web.title || web.uri,
      uri: web.uri
    }));

  return [...new Map(sources.map(source => [source.uri, source])).values()];
}

export async function POST(request) {
  try {
    // Vérification obligatoire de la connexion.
    const authHeader = request.headers.get("authorization");
    const token = authHeader?.replace(/^Bearer\s+/i, "");

    if (!token) {
      return NextResponse.json(
        { error: "Connecte-toi pour utiliser l'Assistant IA." },
        { status: 401 }
      );
    }

    const supabaseAuth = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false
        }
      }
    );

    const { data: authData, error: authError } =
      await supabaseAuth.auth.getUser(token);

    if (authError || !authData.user) {
      return NextResponse.json(
        { error: "Session invalide. Connecte-toi à nouveau." },
        { status: 401 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey || !apiKey.trim()) {
      return NextResponse.json(
        { error: "Clé Gemini absente du serveur. Vérifie GEMINI_API_KEY sur Vercel." },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const fichier = formData.get("fichier");
    const actionRecue = formData.get("action");
    const action = actionRecue === "question" ? "chat" : actionRecue;
    const question = String(formData.get("question") || "");

    if (!fichier || typeof fichier.arrayBuffer !== "function") {
      return NextResponse.json(
        { error: "Aucun fichier PDF reçu." },
        { status: 400 }
      );
    }

    if (
      !fichier.name?.toLowerCase().endsWith(".pdf") ||
      fichier.type !== "application/pdf"
    ) {
      return NextResponse.json(
        { error: "Le fichier doit être un PDF valide." },
        { status: 400 }
      );
    }

    if (fichier.size > 4 * 1024 * 1024) {
      return NextResponse.json(
        { error: "PDF trop volumineux. Utilise un fichier de moins de 4 Mo." },
        { status: 413 }
      );
    }

    if (!["resume", "qcm", "flashcards", "chat", "professeur"].includes(action)) {
      return NextResponse.json(
        { error: "Action inconnue." },
        { status: 400 }
      );
    }

    if (action === "chat" && !question.trim()) {
      return NextResponse.json(
        { error: "Écris une question avant de continuer." },
        { status: 400 }
      );
    }

    const prompt = action === "chat"
      ? `Tu es le professeur particulier de médecine de l'étudiant. Tu es pédagogue, rigoureux, patient et capable d'expliquer les notions à un étudiant de deuxième année.

DOCUMENT DE RÉFÉRENCE :
Lis le PDF fourni et identifie le thème, les notions et le niveau du cours.

TA MISSION :
Réponds à la question de l'étudiant en prenant le cours comme point de départ, mais ne te limite jamais à recopier les diapositives.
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
Évite les réponses superficielles, les répétitions et les longues citations du PDF.

QUESTION DE L'ÉTUDIANT :
${question}`
      : PROMPTS[action];

    const base64 = Buffer.from(
      await fichier.arrayBuffer()
    ).toString("base64");

    const body = {
      contents: [{
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: "application/pdf",
              data: base64
            }
          }
        ]
      }],
      generationConfig: {
        temperature: action === "chat" ? 0.65 : action === "qcm" ? 0.35 : action === "professeur" ? 0.25 : 0.4,
        maxOutputTokens: action === "professeur" ? 16000 : 8192
      }
    };

    // La recherche Google est activée uniquement pour les questions de l'étudiant.
    // Gemini décide lui-même si une recherche externe est utile.
    if (action === "chat") {
      body.tools = [{ googleSearch: {} }];
    }

    let lastError = null;

    for (const model of MODELS) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 55000);

      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey
            },
            body: JSON.stringify(body),
            signal: controller.signal
          }
        );

        const data = await response.json();

        if (response.ok) {
          const candidate = data.candidates?.[0];
          const resultat = candidate?.content?.parts
            ?.map(part => part.text || "")
            .join("\n")
            .trim();

          if (!resultat) {
            return NextResponse.json(
              { error: "Le modèle n'a retourné aucun texte. Réessaie." },
              { status: 502 }
            );
          }

          return NextResponse.json({
            resultat,
            model,
            sources: action === "chat" ? extraireSources(candidate) : []
          });
        }

        lastError = data.error?.message || "Erreur Gemini.";

        if (![429, 500, 503].includes(response.status)) {
          return NextResponse.json(
            { error: lastError, code: response.status },
            { status: response.status }
          );
        }
      } catch (error) {
        lastError = error.name === "AbortError"
          ? "Le modèle met trop de temps à répondre."
          : error.message;
      } finally {
        clearTimeout(timeout);
      }
    }

    return NextResponse.json(
      {
        error: "Les modèles Gemini sont momentanément indisponibles. Réessaie dans quelques minutes.",
        details: lastError
      },
      { status: 503 }
    );

  } catch (error) {
    console.error("Erreur moteur IA :", error);

    return NextResponse.json(
      { error: "Erreur interne : " + error.message },
      { status: 500 }
    );
  }
}
