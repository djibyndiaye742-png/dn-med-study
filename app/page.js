"use client";
import dynamic from "next/dynamic";

const Anatomie3D = dynamic(
  () => import("./Anatomie3D"),
  { ssr: false }
);

import { useEffect, useMemo, useState } from "react";

import {Activity, Home, BookOpen, Brain, ClipboardList, Sparkles,
  GraduationCap, Layers, FileText, Search, Plus, X,
  Menu, ChevronRight, ArrowLeft, Upload, ExternalLink,
  Trash2, Clock, FolderOpen, FilePlus2, Settings,
  LogOut, UserRound, LoaderCircle, Download,
  BookMarked, RefreshCw, Stethoscope, ShieldCheck,
  History, Bookmark, FileCheck, Eye, CheckCircle2
} from "lucide-react";
import { supabase } from "../lib/supabase";
import PatientVirtuel from "./PatientVirtuel";

const PdfViewer = dynamic(() => import("./PdfViewer"), {
  ssr: false
});
const PptxViewer = dynamic(() => import("./PptxViewer"), {
  ssr: false
});

const ADMIN_EMAIL = "djibyndiaye742@gmail.com";
const STORAGE_BUCKET = "cours-pdf";

const NAVIGATION = [
  { id: "home", label: "Accueil", icon: Home },
  { id: "courses", label: "Mes cours", icon: BookOpen },
  { id: "revision", label: "Réviser", icon: Brain },
  { id: "exams", label: "Examens", icon: ClipboardList },
  { id: "ai", label: "Assistant IA", icon: Sparkles },
  { id: "patient", label: "Patient virtuel", icon: Stethoscope }
];

const TOOLS = [
  {
    id: "qcm",
    title: "Générer des QCM",
    description: "Teste tes connaissances et évalue ton niveau.",
    icon: ClipboardList,
    color: "#2563EB",
    background: "#EAF1FF"
  },
  {
    id: "flashcards",
    title: "Flashcards",
    description: "Mémorise les notions essentielles.",
    icon: Layers,
    color: "#7C3AED",
    background: "#F1EAFE"
  },
  {
    id: "resume",
    title: "Résumés",
    description: "Transforme tes cours en fiches de révision.",
    icon: FileText,
    color: "#0891B2",
    background: "#E4F7FB"
  }
];

function normalize(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function getSubjectVisual(name = "") {
  const value = normalize(name);
  const rules = [
    { keys: ["histolog", "embryolog", "embryo"], emoji: "🔬", theme: "histo-embryo", label: "Tissus humains" },
    { keys: ["semiolog", "sémiolog"], emoji: "🩺", theme: "semiologie", label: "Examen clinique" },
    { keys: ["soins infirm", "infirmier", "infirmiere", "infirmière"], emoji: "💉", theme: "soins-infirmiers", label: "Soins infirmiers" },
    { keys: ["biophys"], emoji: "⚛️", theme: "biophysique", label: "Atome et matière" },
    { keys: ["physique"], emoji: "E=mc²", theme: "physique", label: "Formules physiques" },
    { keys: ["anglais", "english"], emoji: "🇬🇧", theme: "anglais", label: "English language" },
    { keys: ["mathem", "mathém"], emoji: "∑", theme: "mathematiques", label: "Formules mathématiques" },
    { keys: ["biochim", "chimie", "metabol", "métabol"], emoji: "🧬", theme: "biochimie", label: "ADN et molécules" },
    { keys: ["anatom", "morpholog"], emoji: "🫀", theme: "anatomie", label: "Corps humain" },
    { keys: ["cardio", "coeur", "cœur"], emoji: "❤️", theme: "cardio", label: "Système cardiovasculaire" },
    { keys: ["neuro", "neurolog", "psychiatr"], emoji: "🧠", theme: "neuro", label: "Système nerveux" },
    { keys: ["parasito", "parasit"], emoji: "🦠", theme: "parasito", label: "Parasites" },
    { keys: ["microbio", "bacterio", "virolog", "infect"], emoji: "🔬", theme: "microbio", label: "Micro-organismes" },
    { keys: ["hemato", "hémato", "sang", "immuno"], emoji: "🩸", theme: "hemato", label: "Sang et immunité" },
    { keys: ["pharmaco", "medicament", "médicament", "therapeut", "thérapeut"], emoji: "💊", theme: "pharmaco", label: "Médicaments" },
    { keys: ["physio", "physiolog"], emoji: "🫀", theme: "physio", label: "Fonctions vitales" },
    { keys: ["pneumo", "respir", "pulmo"], emoji: "🫁", theme: "respiratoire", label: "Appareil respiratoire" },
    { keys: ["digest", "gastro", "hepat", "hépat"], emoji: "🫃", theme: "digestif", label: "Appareil digestif" },
    { keys: ["ophtal", "vision", "oeil", "œil"], emoji: "👁️", theme: "ophtalmo", label: "Vision" },
    { keys: ["dermato", "peau"], emoji: "🧴", theme: "dermato", label: "Peau" },
    { keys: ["gyneco", "gynéco", "obstet", "obstét"], emoji: "🩺", theme: "gyneco", label: "Santé de la femme" },
    { keys: ["pediatr", "pédiatr"], emoji: "👶", theme: "pediatrie", label: "Pédiatrie" },
    { keys: ["radiolog", "imagerie", "radio"], emoji: "🩻", theme: "imagerie", label: "Imagerie médicale" },
    { keys: ["chirurg", "urgence", "reanim", "réanim"], emoji: "🩹", theme: "chirurgie", label: "Pratique clinique" },
    { keys: ["odont", "dentaire", "stomat"], emoji: "🦷", theme: "odontologie", label: "Santé bucco-dentaire" },
    { keys: ["genet", "génét", "biologie", "molecul", "molécul"], emoji: "🧬", theme: "genetique", label: "Sciences biologiques" },
    { keys: ["sante publique", "épidem", "epidem", "prevention", "prévention"], emoji: "🌍", theme: "sante-publique", label: "Santé des populations" }
  ];
  const match = rules.find(rule => rule.keys.some(key => value.includes(normalize(key))));
  return match || { emoji: "📚", theme: "general", label: "Discipline médicale" };
}

function getCourseUrl(item) {
  return (
    item?.url ||
    item?.pdf_url ||
    item?.pdfUrl ||
    item?.fichierUrl ||
    item?.fichier_url ||
    item?.lien ||
    ""
  );
}

async function resoudreUrlCours(url) {
  if (!url) return "";

  // Les anciens liens Supabase ou externes continuent de fonctionner.
  if (!url.startsWith("b2://")) return url;

  const {
    data: { session },
    error: sessionError
  } = await supabase.auth.getSession();

  if (sessionError || !session?.access_token) {
    throw new Error("Connecte-toi pour accéder à ce document.");
  }

  const response = await fetch("/api/storage", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`
    },
    body: JSON.stringify({
      action: "download",
      storageKey: url.slice("b2://".length)
    })
  });

  const result = await response.json();

  if (!response.ok || !result.downloadUrl) {
    throw new Error(result.error || "Impossible d'obtenir le lien sécurisé du document.");
  }

  return result.downloadUrl;
}

function formatDate(value) {
  if (!value) return "Date inconnue";

  const date = value?.toDate
    ? value.toDate()
    : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Date inconnue";
  }

  return date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

/* COMPOSANTS */

function IconTile({ icon: Icon, color, background, size = 27 }) {
  return (
    <div className="icon-tile" style={{ color, background }}>
      <Icon size={size} strokeWidth={1.8} />
    </div>
  );
}

function SectionTitle({ eyebrow, title, description, action }) {
  return (
    <div className="section-title">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}

function EmptyState({
  icon: Icon = FolderOpen,
  title,
  description
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon size={35} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  required = false
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder || ""}
        required={required}
      />
    </label>
  );
}

function SelectField({ label, value, onChange, options }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
      >
        <option value="">Sélectionner</option>

        {options.map((option, index) => {
          const optionValue =
            typeof option === "string"
              ? option
              : option.value;

          const optionLabel =
            typeof option === "string"
              ? option
              : option.label;

          return (
            <option key={index} value={optionValue}>
              {optionLabel}
            </option>
          );
        })}
      </select>
    </label>
  );
}

function Modal({ title, children, onClose }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-card"
        onClick={e => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>{title}</h2>

          <button
            type="button"
            className="icon-button"
            onClick={onClose}
          >
            <X size={21} />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}


function parseQCMResult(content) {
  if (!content) return null;

  try {
    let raw = String(content).trim();
    raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const start = raw.indexOf("{");
      const end = raw.lastIndexOf("}");
      if (start < 0 || end <= start) return null;
      parsed = JSON.parse(raw.slice(start, end + 1));
    }

    if (!Array.isArray(parsed.questions) || !parsed.questions.length) {
      return null;
    }

    const questions = parsed.questions.map((question, index) => {
      const options = Array.isArray(question.options)
        ? Object.fromEntries(
            question.options.map((option, optionIndex) => [
              String(option.letter || String.fromCharCode(65 + optionIndex))
                .trim().toUpperCase(),
              option.text || option.value || ""
            ])
          )
        : Object.fromEntries(
            Object.entries(question.options || {}).map(([key, value]) => [
              key.toUpperCase(),
              value
            ])
          );

      const rawAnswers =
        question.correctAnswers ??
        question.correct_answers ??
        question.reponses_correctes ??
        question.answer ??
        [];

      const correctAnswers = [...new Set(
        (Array.isArray(rawAnswers) ? rawAnswers : [rawAnswers])
          .flatMap(value =>
            String(value).toUpperCase().split(/[,;\s/]+/)
          )
          .filter(value => /^[A-Z]$/.test(value))
      )];

      const type = String(question.type || "")
        .trim()
        .toLowerCase();

      // Le type dépend du format du QCM,
      // jamais du nombre de bonnes réponses.
      const isGroupage =
        type === "groupage" ||
        type === "multiple" ||
        type === "multiple_choice" ||
        question.multiple === true;

      return {
        id: question.id || `q-${index + 1}`,
        question: question.question || question.enonce ||
          `Question ${index + 1}`,
        type: isGroupage ? "multiple" : "single",
        options,
        correctAnswers,
        explanation: question.explanation ||
          question.explication || ""
      };
    }).filter(question =>
      question.question &&
      Object.keys(question.options).length >= 2 &&
      (
        question.type === "multiple" ||
        question.correctAnswers.length > 0
      )
    );

    return questions.length
      ? {
          title: parsed.title || "Entraînement QCM",
          questions
        }
      : null;

  } catch (error) {
    console.warn("Format QCM non reconnu :", error);
    return null;
  }
}


function StudyResult({ content, kind }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [ratings, setRatings] = useState({});
  const [filter, setFilter] = useState("all");

  const flashcardData = useMemo(() => {
    if (kind !== "flashcards") return { title: "", cards: [] };

    const rawContent = String(content || "").trim();
    let parsed = null;

    // L'API renvoie maintenant un JSON : { title, flashcards: [...] }.
    // On accepte aussi les blocs ```json ... ``` et le JSON entouré de texte.
    const cleaned = rawContent
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    try {
      parsed = JSON.parse(cleaned);
    } catch {
      const firstObject = cleaned.indexOf("{");
      const lastObject = cleaned.lastIndexOf("}");
      const firstArray = cleaned.indexOf("[");
      const lastArray = cleaned.lastIndexOf("]");

      try {
        if (firstObject >= 0 && lastObject > firstObject) {
          parsed = JSON.parse(cleaned.slice(firstObject, lastObject + 1));
        } else if (firstArray >= 0 && lastArray > firstArray) {
          parsed = JSON.parse(cleaned.slice(firstArray, lastArray + 1));
        }
      } catch {
        parsed = null;
      }
    }

    const sourceCards = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.flashcards)
        ? parsed.flashcards
        : Array.isArray(parsed?.cards)
          ? parsed.cards
          : null;

    if (sourceCards) {
      const cards = sourceCards
        .map((card, index) => ({
          id: card?.id ?? index,
          question: String(
            card?.question ?? card?.front ?? card?.recto ?? ""
          ).trim(),
          answer: String(
            card?.answer ?? card?.back ?? card?.verso ?? ""
          ).trim()
        }))
        .filter(card => card.question && card.answer);

      return {
        title: String(parsed?.title || parsed?.titre || "").trim(),
        cards
      };
    }

    // Compatibilité avec l'ancien format texte « Question : / Réponse : ».
    const lines = rawContent.replace(/\r/g, "").split("\n");
    const cards = [];
    let current = null;
    let currentField = "";

    function saveCard() {
      if (current?.question?.trim() && current?.answer?.trim()) {
        cards.push({
          id: cards.length,
          question: current.question.trim(),
          answer: current.answer.trim()
        });
      }
    }

    lines.forEach(raw => {
      let line = raw.trim();
      if (!line) return;

      line = line.replace(/^[-*•]\s*/, "");
      line = line.replace(/^\d+[.)]\s*/, "");

      const questionMatch = line.match(
        /^(?:\*\*)?(?:Question|Q)\s*[:：-]\s*(.*?)(?:\*\*)?$/i
      );
      const answerMatch = line.match(
        /^(?:\*\*)?(?:Réponse|Reponse|Answer|R)\s*[:：-]\s*(.*?)(?:\*\*)?$/i
      );

      if (questionMatch) {
        saveCard();
        current = {
          question: questionMatch[1].replace(/\*\*/g, ""),
          answer: ""
        };
        currentField = "question";
        return;
      }

      if (answerMatch && current) {
        current.answer = answerMatch[1].replace(/\*\*/g, "");
        currentField = "answer";
        return;
      }

      if (current && currentField) {
        const cleanLine = line.replace(/\*\*/g, "");
        current[currentField] +=
          (current[currentField] ? " " : "") + cleanLine;
      }
    });

    saveCard();
    return { title: "", cards };
  }, [content, kind]);

  const flashcards = flashcardData.cards;

  const visibleCards = useMemo(() => {
    return flashcards.filter(card => {
      if (filter === "all") return true;
      return ratings[card.id] === filter;
    });
  }, [flashcards, ratings, filter]);

  const currentCard = visibleCards[currentIndex];

  function changeFilter(value) {
    setFilter(value);
    setCurrentIndex(0);
    setFlipped(false);
  }

  function nextCard() {
    setCurrentIndex(index =>
      Math.min(index + 1, visibleCards.length - 1)
    );
    setFlipped(false);
  }

  function previousCard() {
    setCurrentIndex(index => Math.max(index - 1, 0));
    setFlipped(false);
  }

  function rateCard(value) {
    if (!currentCard) return;

    setRatings(previous => ({
      ...previous,
      [currentCard.id]: value
    }));

    setFlipped(false);

    if (currentIndex < visibleCards.length - 1) {
      setCurrentIndex(index => index + 1);
    }
  }

  if (kind === "flashcards" && flashcards.length > 0) {
    const total = visibleCards.length;
    const progress = total
      ? Math.round(((currentIndex + 1) / total) * 100)
      : 0;

    const difficultCount = flashcards.filter(
      card => ratings[card.id] === "difficult"
    ).length;

    const reviewCount = flashcards.filter(
      card => ratings[card.id] === "review"
    ).length;

    const acquiredCount = flashcards.filter(
      card => ratings[card.id] === "acquired"
    ).length;

    return (
      <article className="study-result study-flashcards">

        <div className="study-result-label">
          CARTES DE MÉMORISATION
        </div>

        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          margin: "18px 0"
        }}>
          <div>
            <h3 style={{
              margin: 0,
              fontSize: 19,
              color: "#17365D"
            }}>
              {flashcardData.title || "Révision active"}
            </h3>

            <p style={{
              margin: "5px 0 0",
              color: "#64748B",
              fontSize: 12
            }}>
              {flashcards.length} cartes à mémoriser
            </p>
          </div>

          <div style={{
            background: "#EFF6FF",
            color: "#2563EB",
            padding: "9px 14px",
            borderRadius: 10,
            fontWeight: 800,
            fontSize: 13
          }}>
            {acquiredCount}/{flashcards.length} acquises
          </div>
        </div>

        <div style={{
          display: "flex",
          gap: 7,
          flexWrap: "wrap",
          marginBottom: 17
        }}>
          {[
            ["all", "Toutes"],
            ["review", `À revoir (${reviewCount})`],
            ["difficult", `Difficiles (${difficultCount})`],
            ["acquired", `Acquises (${acquiredCount})`]
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => changeFilter(value)}
              style={{
                border: filter === value
                  ? "1px solid #2563EB"
                  : "1px solid #E2E8F0",
                background: filter === value
                  ? "#2563EB"
                  : "#FFFFFF",
                color: filter === value
                  ? "#FFFFFF"
                  : "#475569",
                borderRadius: 20,
                padding: "8px 13px",
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer"
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {total === 0 ? (
          <div style={{
            padding: 30,
            textAlign: "center",
            background: "#F8FAFC",
            borderRadius: 14,
            color: "#64748B"
          }}>
            <p style={{ fontWeight: 700 }}>
              Aucune carte dans cette catégorie.
            </p>

            <button
              type="button"
              onClick={() => changeFilter("all")}
              style={{
                border: 0,
                background: "#2563EB",
                color: "white",
                padding: "10px 17px",
                borderRadius: 9,
                cursor: "pointer"
              }}
            >
              Voir toutes les cartes
            </button>
          </div>
        ) : (
          <>
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 12,
              color: "#64748B",
              marginBottom: 8
            }}>
              <strong>
                Carte {currentIndex + 1} sur {total}
              </strong>

              <span>{progress}%</span>
            </div>

            <div style={{
              height: 7,
              background: "#E2E8F0",
              borderRadius: 20,
              overflow: "hidden",
              marginBottom: 20
            }}>
              <div style={{
                width: `${progress}%`,
                height: "100%",
                background: "linear-gradient(90deg,#2563EB,#06B6D4)",
                borderRadius: 20,
                transition: "width .25s ease"
              }} />
            </div>

            <div
              onClick={() => setFlipped(value => !value)}
              style={{
                minHeight: 245,
                padding: "28px 22px",
                borderRadius: 19,
                border: "1px solid #DCE8F8",
                background: flipped
                  ? "linear-gradient(145deg,#EFF6FF,#F8FAFC)"
                  : "linear-gradient(145deg,#FFFFFF,#F1F7FF)",
                boxShadow: "0 8px 25px #19365A10",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                alignItems: "center",
                textAlign: "center",
                cursor: "pointer",
                transition: "background .2s ease"
              }}
            >
              <span style={{
                fontSize: 10,
                fontWeight: 900,
                letterSpacing: 1.5,
                color: flipped ? "#059669" : "#2563EB",
                marginBottom: 20
              }}>
                {flipped ? "RÉPONSE" : "QUESTION"}
              </span>

              <div style={{
                fontSize: 17,
                lineHeight: 1.7,
                fontWeight: 700,
                color: "#1E293B",
                whiteSpace: "pre-wrap"
              }}>
                {flipped
                  ? currentCard.answer
                  : currentCard.question}
              </div>

              <span style={{
                marginTop: 25,
                color: "#64748B",
                fontSize: 11
              }}>
                Appuie sur la carte pour {flipped ? "revoir la question" : "révéler la réponse"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setFlipped(value => !value)}
              style={{
                width: "100%",
                marginTop: 13,
                padding: 13,
                border: 0,
                borderRadius: 11,
                background: "#EFF6FF",
                color: "#2563EB",
                fontWeight: 800,
                cursor: "pointer"
              }}
            >
              {flipped ? "Revoir la question" : "Afficher la réponse"}
            </button>

            {flipped && (
              <div style={{ marginTop: 20 }}>
                <p style={{
                  textAlign: "center",
                  fontSize: 12,
                  fontWeight: 800,
                  color: "#475569",
                  marginBottom: 12
                }}>
                  Comment maîtrises-tu cette notion ?
                </p>

                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                  gap: 8
                }}>
                  {[
                    ["review", "À revoir", "#FFF7ED", "#C2410C"],
                    ["difficult", "Difficile", "#FEF2F2", "#DC2626"],
                    ["acquired", "Acquis", "#ECFDF5", "#059669"]
                  ].map(([value, label, background, color]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => rateCard(value)}
                      style={{
                        padding: "12px 5px",
                        border: `1px solid ${color}30`,
                        borderRadius: 10,
                        background,
                        color,
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: "pointer"
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 12,
              marginTop: 22
            }}>
              <button
                type="button"
                onClick={previousCard}
                disabled={currentIndex === 0}
                style={{
                  padding: "11px 17px",
                  border: "1px solid #E2E8F0",
                  borderRadius: 10,
                  background: "#FFFFFF",
                  color: "#475569",
                  fontWeight: 700,
                  cursor: currentIndex === 0 ? "not-allowed" : "pointer",
                  opacity: currentIndex === 0 ? 0.4 : 1
                }}
              >
                ← Précédente
              </button>

              <button
                type="button"
                onClick={nextCard}
                disabled={currentIndex === total - 1}
                style={{
                  padding: "11px 17px",
                  border: 0,
                  borderRadius: 10,
                  background: "#2563EB",
                  color: "#FFFFFF",
                  fontWeight: 700,
                  cursor: currentIndex === total - 1 ? "not-allowed" : "pointer",
                  opacity: currentIndex === total - 1 ? 0.4 : 1
                }}
              >
                Suivante →
              </button>
            </div>
          </>
        )}
      </article>
    );
  }

  // Affichage habituel des résumés et explications.
  const normalizedContent = String(content || "")
    .replace(/\r/g, "")
    // Convertir les balises de retour à la ligne produites dans les cellules de tableau.
    .replace(/<br\s*\/?\s*>/gi, "\n")
    // Nettoyer les délimiteurs mathématiques et convertir les commandes LaTeX courantes.
    .replace(/\$\$?/g, "")
    .replace(/\\\(|\\\)|\\\[|\\\]/g, "")
    .replace(/\\text\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\mathrm\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\operatorname\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\rightarrow|\\to/g, "→")
    .replace(/\\leftarrow/g, "←")
    .replace(/\\leftrightarrow/g, "↔")
    .replace(/\\times/g, "×")
    .replace(/\\geq/g, "≥")
    .replace(/\\leq/g, "≤")
    .replace(/\\neq/g, "≠")
    .replace(/\\approx/g, "≈")
    .replace(/\\pm/g, "±")
    .replace(/\\alpha/g, "α")
    .replace(/\\beta/g, "β")
    .replace(/\\gamma/g, "γ")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\mu/g, "μ")
    .replace(/\\%/g, "%")
    .replace(/\\_/g, "_")
    .replace(/\\\\/g, "\n")
    .replace(/[ \t]+\n/g, "\n");
  const lines = normalizedContent.split("\n");

  const blocks = [];
  let paragraph = [];
  let list = [];
  let listType = "";
  let tableRows = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({
        type: "p",
        text: paragraph.join(" ")
      });
      paragraph = [];
    }
  };

  const flushList = () => {
    if (list.length) {
      blocks.push({
        type: listType,
        items: list
      });

      list = [];
      listType = "";
    }
  };

  const flushTable = () => {
    if (tableRows.length) {
      blocks.push({ type: "table", rows: tableRows });
      tableRows = [];
    }
  };

  const inline = value =>
    String(value).split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**")
        ? <strong key={i}>{part.slice(2, -2)}</strong>
        : part.startsWith("*") && part.endsWith("*")
          ? <em key={i}>{part.slice(1, -1)}</em>
          : part.startsWith("`") && part.endsWith("`")
            ? <code key={i}>{part.slice(1, -1)}</code>
            : part
    );

  lines.forEach(raw => {
    const line = raw.trim();

    if (!line) {
      flushParagraph();
      flushList();
      flushTable();
      return;
    }

    // Séparateurs Markdown : ne pas les afficher comme du texte brut.
    if (/^(---+|___+|\*\*\*+)$/.test(line)) {
      flushParagraph();
      flushList();
      flushTable();
      return;
    }

    // Tableaux Markdown : conserver les colonnes dans un conteneur défilant.
    if (line.includes("|") && /^\|?\s*:?-{2,}/.test(line.replace(/^\|/, ""))) {
      flushParagraph();
      flushList();
      return;
    }
    if (line.includes("|") && (tableRows.length || /^\|?.+\|.+\|?$/.test(line))) {
      flushParagraph();
      flushList();
      const cells = line.replace(/^\|/, "").replace(/\|$/, "").split("|").map(cell => cell.trim());
      if (!cells.every(cell => /^:?-{2,}:?$/.test(cell))) tableRows.push(cells);
      return;
    }
    flushTable();

    const heading =
      line.match(/^(#{1,3})\s+(.+)$/) ||
      line.match(/^\*\*(.+)\*\*:?$/);

    if (heading) {
      flushParagraph();
      flushList();

      blocks.push({
        type: "h",
        level: heading[2] ? heading[1].length : 2,
        text: heading[2] || heading[1]
      });

      return;
    }

    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    const bullet = line.match(/^[-*•]\s+(.+)$/);

    if (numbered || bullet) {
      flushParagraph();

      const type = numbered ? "ol" : "ul";

      if (list.length && listType !== type) {
        flushList();
      }

      listType = type;
      list.push(numbered ? numbered[1] : bullet[1]);
      return;
    }

    flushList();
    paragraph.push(line);
  });

  flushParagraph();
  flushList();
  flushTable();

  const label =
    kind === "resume"
      ? "FICHE DE RÉVISION"
      : kind === "flashcards"
        ? "CARTES DE MÉMORISATION"
        : "EXPLICATION PÉDAGOGIQUE";

  return (
    <article className={`study-result study-${kind || "default"}`}>
      <div className="study-result-label">{label}</div>

      {blocks.map((block, i) =>
        block.type === "h" ? (
          block.level === 1
            ? <h2 key={i}>{inline(block.text)}</h2>
            : <h3 key={i}>{inline(block.text)}</h3>
        ) : block.type === "p" ? (
          <p key={i}>{inline(block.text)}</p>
        ) : block.type === "table" ? (
          <div className="study-table-wrap" key={i}>
            <table className="study-table">
              <thead><tr>{block.rows[0]?.map((cell, j) => <th key={j}>{inline(cell)}</th>)}</tr></thead>
              <tbody>{block.rows.slice(1).map((row, rowIndex) => (
                <tr key={rowIndex}>{row.map((cell, j) => <td key={j}>{inline(cell)}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        ) : block.type === "ol" ? (
          <ol key={i}>
            {block.items.map((item, j) => (
              <li key={j}>{inline(item)}</li>
            ))}
          </ol>
        ) : (
          <ul key={i}>
            {block.items.map((item, j) => (
              <li key={j}>{inline(item)}</li>
            ))}
          </ul>
        )
      )}
    </article>
  );
    }

function QCMResult({ content }) {
  const quiz = useMemo(() => parseQCMResult(content), [content]);
  const [answers, setAnswers] = useState({});
  const [verified, setVerified] = useState({});

  if (!quiz) {
    return <div className="result-content">{content}</div>;
  }

  const total = quiz.questions.length;
  const verifiedCount = Object.keys(verified).length;

  const correctCount = quiz.questions.filter((question, index) => {
    if (!verified[index]) return false;

    const selected = answers[index] || [];

    return selected.length === question.correctAnswers.length &&
      selected.every(answer => question.correctAnswers.includes(answer));
  }).length;

  const progress = total
    ? Math.round((verifiedCount / total) * 100)
    : 0;

  function toggleAnswer(questionIndex, letter, type) {
    if (verified[questionIndex]) return;

    setAnswers(current => {
      const selected = current[questionIndex] || [];

      const next = type === "multiple"
        ? selected.includes(letter)
          ? selected.filter(item => item !== letter)
          : [...selected, letter]
        : [letter];

      return { ...current, [questionIndex]: next };
    });
  }

  function verifyAnswer(questionIndex) {
    if (!(answers[questionIndex] || []).length) return;

    setVerified(current => ({
      ...current,
      [questionIndex]: true
    }));
  }

  function resetQuiz() {
    setAnswers({});
    setVerified({});
  }

  return (
    <div className="qcm-experience">
      <div className="qcm-summary">
        <div>
          <span className="qcm-kicker">
            ENTRAÎNEMENT PERSONNALISÉ
          </span>
          <h3>{quiz.title}</h3>
          <p>{total} questions · {total * 4} propositions à examiner</p>
        </div>

        <div className="qcm-score">
          <strong>{correctCount}<small>/{total}</small></strong>
          <span>Bonnes réponses</span>
        </div>
      </div>

      <div className="qcm-progress">
        <div className="qcm-progress-label">
          <span>Progression</span>
          <strong>{verifiedCount}/{total} corrigées</strong>
        </div>

        <div className="qcm-progress-track">
          <div
            className="qcm-progress-fill"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {quiz.questions.map((question, index) => {
        const selected = answers[index] || [];
        const isVerified = Boolean(verified[index]);

        const isCorrect =
          selected.length === question.correctAnswers.length &&
          selected.every(answer =>
            question.correctAnswers.includes(answer)
          );

        const letters = Object.keys(question.options).sort();

        // Groupage : autoriser plusieurs sélections.
        const isMultiple =
          question.type === "multiple" ||
          question.correctAnswers.length > 1;

        return (
          <article
            className={`qcm-card ${
              isVerified
                ? isCorrect
                  ? "qcm-card-correct"
                  : "qcm-card-wrong"
                : ""
            }`}
            key={question.id}
          >
            <div className="qcm-card-top">
              <span className="qcm-number">
                QUESTION {String(index + 1).padStart(2, "0")}
              </span>

              <span className={`qcm-type ${question.type}`}>
                {isMultiple
                  ? "Groupage · Plusieurs réponses possibles"
                  : "Une seule réponse"}
              </span>
            </div>

            <h4 className="qcm-question">
              {question.question}
            </h4>

            <div className="qcm-options">
              {letters.map(letter => {
                const chosen = selected.includes(letter);
                const correct =
                  question.correctAnswers.includes(letter);

                let stateClass = chosen ? "chosen" : "";

                if (isVerified && correct) {
                  stateClass = "option-correct";
                } else if (isVerified && chosen && !correct) {
                  stateClass = "option-wrong";
                }

                return (
                  <button
                    type="button"
                    key={letter}
                    className={`qcm-option ${stateClass}`}
                    onClick={() =>
                      toggleAnswer(
                        index,
                        letter,
                        isMultiple ? "multiple" : "single"
                      )
                    }
                    disabled={isVerified}
                    aria-pressed={chosen}
                  >
                    <span className="qcm-letter">
                      {letter}
                    </span>

                    <span className="qcm-option-text">
                      {question.options[letter]}
                    </span>

                    {isVerified && correct && (
                      <CheckCircle2
                        size={19}
                        className="qcm-option-icon"
                      />
                    )}

                    {isVerified && chosen && !correct && (
                      <X
                        size={19}
                        className="qcm-option-icon"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {!isVerified ? (
              <button
                type="button"
                className="qcm-correct-button"
                onClick={() => verifyAnswer(index)}
                disabled={selected.length === 0}
              >
                Vérifier ma réponse
                <ChevronRight size={17} />
              </button>
            ) : (
              <div
                className={`qcm-explanation ${
                  isCorrect ? "success" : "error"
                }`}
              >
                <div className="qcm-explanation-title">
                  {isCorrect
                    ? <CheckCircle2 size={19} />
                    : <Brain size={19} />}

                  <strong>
                    {isCorrect
                      ? "Excellente réponse !"
                      : "Correction"}
                  </strong>
                </div>

                <p>
                  <b>
                    Réponse
                    {question.correctAnswers.length > 1 ? "s" : ""}
                    {" correcte"}
                    {question.correctAnswers.length > 1 ? "s" : ""}
                    {" : "}
                  </b>

                  {question.correctAnswers.join(", ")}
                </p>

                {question.explanation && (
                  <p>{question.explanation}</p>
                )}
              </div>
            )}
          </article>
        );
      })}

      {verifiedCount === total && (
        <div className="qcm-final-result">
          <div className="qcm-final-icon">
            <GraduationCap size={27} />
          </div>

          <div>
function QCMResult({ content }) {
  const quiz = useMemo(() => parseQCMResult(content), [content]);
  const [answers, setAnswers] = useState({});
  const [verified, setVerified] = useState({});

  if (!quiz) {
    return <div className="result-content">{content}</div>;
  }

  const total = quiz.questions.length;
  const verifiedCount = Object.keys(verified).length;

  const correctCount = quiz.questions.filter((question, index) => {
    if (!verified[index]) return false;

    const selected = answers[index] || [];

    return selected.length === question.correctAnswers.length &&
      selected.every(answer =>
        question.correctAnswers.includes(answer)
      );
  }).length;

  const progress = total
    ? Math.round((verifiedCount / total) * 100)
    : 0;

  function toggleAnswer(questionIndex, letter, type) {
    if (verified[questionIndex]) return;

    setAnswers(current => {
      const selected = current[questionIndex] || [];

      const next = type === "multiple"
        ? selected.includes(letter)
          ? selected.filter(item => item !== letter)
          : [...selected, letter]
        : [letter];

      return {
        ...current,
        [questionIndex]: next
      };
    });
  }

  function verifyAnswer(questionIndex) {
    const question = quiz.questions[questionIndex];
    const selected = answers[questionIndex] || [];

    // Un groupage peut être validé sans cocher de proposition.
    if (question.type !== "multiple" && !selected.length) {
      return;
    }

    setVerified(current => ({
      ...current,
      [questionIndex]: true
    }));
  }

  function resetQuiz() {
    setAnswers({});
    setVerified({});
  }

  return (
    <div className="qcm-experience">
      <div className="qcm-summary">
        <div>
          <span className="qcm-kicker">
            ENTRAÎNEMENT PERSONNALISÉ
          </span>
          <h3>{quiz.title}</h3>
          <p>{total} questions</p>
        </div>

        <div className="qcm-score">
          <strong>{correctCount}<small>/{total}</small></strong>
          <span>Bonnes réponses</span>
        </div>
      </div>

      <div className="qcm-progress">
        <div className="qcm-progress-label">
          <span>Progression</span>
          <strong>{verifiedCount}/{total} corrigées</strong>
        </div>

        <div className="qcm-progress-track">
          <div
            className="qcm-progress-fill"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {quiz.questions.map((question, index) => {
        const selected = answers[index] || [];
        const isVerified = Boolean(verified[index]);

        const isMultiple = question.type === "multiple";

        const isCorrect =
          selected.length === question.correctAnswers.length &&
          selected.every(answer =>
            question.correctAnswers.includes(answer)
          );

        const letters = Object.keys(question.options).sort();

        return (
          <article
            className={`qcm-card ${
              isVerified
                ? isCorrect
                  ? "qcm-card-correct"
                  : "qcm-card-wrong"
                : ""
            }`}
            key={question.id}
          >
            <div className="qcm-card-top">
              <span className="qcm-number">
                QUESTION {String(index + 1).padStart(2, "0")}
              </span>

              <span className={`qcm-type ${question.type}`}>
                {isMultiple
                  ? "Groupage"
                  : "Une seule réponse"}
              </span>
            </div>

            <h4 className="qcm-question">
              {question.question}
            </h4>

            <div className="qcm-options">
              {letters.map(letter => {
                const chosen = selected.includes(letter);
                const correct =
                  question.correctAnswers.includes(letter);

                let stateClass = chosen ? "chosen" : "";

                if (isVerified && correct) {
                  stateClass = "option-correct";
                } else if (isVerified && chosen && !correct) {
                  stateClass = "option-wrong";
                }

                return (
                  <button
                    type="button"
                    key={letter}
                    className={`qcm-option ${stateClass}`}
                    onClick={() =>
                      toggleAnswer(index, letter, question.type)
                    }
                    disabled={isVerified}
                    aria-pressed={chosen}
                  >
                    <span className="qcm-letter">
                      {letter}
                    </span>

                    <span className="qcm-option-text">
                      {question.options[letter]}
                    </span>

                    {isVerified && correct && (
                      <CheckCircle2
                        size={19}
                        className="qcm-option-icon"
                      />
                    )}

                    {isVerified && chosen && !correct && (
                      <X
                        size={19}
                        className="qcm-option-icon"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {!isVerified ? (
              <button
                type="button"
                className="qcm-correct-button"
                onClick={() => verifyAnswer(index)}
                disabled={!isMultiple && selected.length === 0}
              >
                Vérifier ma réponse
                <ChevronRight size={17} />
              </button>
            ) : (
              <div className={`qcm-explanation ${
                isCorrect ? "success" : "error"
              }`}>
                <div className="qcm-explanation-title">
                  {isCorrect
                    ? <CheckCircle2 size={19} />
                    : <Brain size={19} />}

                  <strong>
                    {isCorrect
                      ? "Excellente réponse !"
                      : "Correction"}
                  </strong>
                </div>

                <p>
                  <b>Réponses correctes : </b>
                  {question.correctAnswers.length
                    ? question.correctAnswers.join(", ")
                    : "Aucune proposition"}
                </p>

                {question.explanation && (
                  <p>{question.explanation}</p>
                )}
              </div>
            )}
          </article>
        );
      })}

      {verifiedCount === total && (
        <div className="qcm-final-result">
          <div className="qcm-final-icon">
            <GraduationCap size={27} />
          </div>

          <div>
            <strong>Entraînement terminé</strong>
            <p>
              Tu as obtenu {correctCount} bonne
              {correctCount > 1 ? "s" : ""} réponse
              {correctCount > 1 ? "s" : ""} sur {total}.
            </p>
          </div>

          <button
            type="button"
            className="outline-button"
            onClick={resetQuiz}
          >
            <RefreshCw size={15} /> Recommencer
          </button>
        </div>
      )}
    </div>
  );
}

/* =====================================================
   APPLICATION DN MED STUDY
===================================================== */

export default function HomePage() {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState({});
  const [loading, setLoading] = useState(true);

  const [active, setActive] = useState("home");
  const [mobileMenu, setMobileMenu] = useState(false);

  const [courses, setCourses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [exams, setExams] = useState([]);
  const [history, setHistory] = useState([]);

  const [search, setSearch] = useState("");
  const [filterUniversity, setFilterUniversity] = useState("");
  const [filterFiliere, setFilterFiliere] = useState("");
  const [filterLevel, setFilterLevel] = useState("");
  const [filterSemester, setFilterSemester] = useState("");
  const [selectedSubject, setSelectedSubject] = useState(null);
  const [selectedYear, setSelectedYear] = useState(null);
const [selectedSemester, setSelectedSemester] = useState(null);

  const [modal, setModal] = useState("");
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(false);
  const [pdfOuvert, setPdfOuvert] = useState(null);

  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);

  const [subjectForm, setSubjectForm] = useState({
    universite: "",
    filiere: "",
    niveau: "",
    semestre: "",
    nom: ""
  });

  const [courseForm, setCourseForm] = useState({
    titre: "",
    matiereId: "",
    url: "",
    description: ""
  });

  const [lessonFiles, setLessonFiles] = useState([]);

  const [examForm, setExamForm] = useState({
    titre: "",
    universite: "",
    filiere: "",
    niveau: "",
    semestre: "",
    matiere: "",
    annee: "",
    url: "",
    correctionUrl: ""
  });

  const [templateSubjectId, setTemplateSubjectId] = useState("");
  const [templateFile, setTemplateFile] = useState(null);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [generatedSubjectId, setGeneratedSubjectId] = useState("");
  const [generatedCount, setGeneratedCount] = useState("3");
  const [generatedExams, setGeneratedExams] = useState([]);
  const [generatingExams, setGeneratingExams] = useState(false);

  const [aiFile, setAiFile] = useState(null);
  const [aiResult, setAiResult] = useState("");
  const [aiResultAction, setAiResultAction] = useState("");
  const [aiSources, setAiSources] = useState([]);
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiAction, setAiAction] = useState("resume");

  const isAdmin =
    normalize(user?.email) === ADMIN_EMAIL.toLowerCase();

  const displayName =
    profile.prenom ||
    profile.firstName ||
    user?.user_metadata?.prenom ||
    user?.user_metadata?.firstName ||
    user?.email?.split("@")[0] ||
    "Étudiant";

  const semesters = [
    "Premier semestre",
    "Deuxième semestre"
  ];

  /* AUTHENTIFICATION SUPABASE */

  useEffect(() => {
  let mounted = true;

  async function verifierSession() {
    try {
      const {
        data: { session },
        error
      } = await supabase.auth.getSession();

      if (error) throw error;
      if (!mounted) return;

      if (!session?.user) {
        setUser(null);
        setLoading(false);
        return;
      }

      setUser(session.user);

      const {
        data: profileData,
        error: profileError
      } = await supabase
        .from("users")
        .select("*")
        .eq("id", session.user.id)
        .maybeSingle();

      if (profileError) {
        console.error("Erreur profil :", profileError);
      }

      if (!mounted) return;

      if (profileData) {
        setProfile(profileData);
      }

      setLoading(false);

    } catch (error) {
      console.error("Erreur authentification :", error);

      if (mounted) {
        setLoading(false);
        alert(error.message || "Impossible de vérifier ta session.");
      }
    }
  }

  verifierSession();

  const {
    data: { subscription }
  } = supabase.auth.onAuthStateChange((event, session) => {
    if (!mounted) return;

    if (event === "SIGNED_OUT" || !session?.user) {
      setUser(null);
      setProfile({});
      setLoading(false);
      return;
    }

    setUser(session.user);
  });

  return () => {
    mounted = false;
    subscription.unsubscribe();
  };
}, []);

    

  /* CHARGEMENT DES DONNÉES */

  async function chargerDonnees() {
    try {
      const [
        courseResponse,
        subjectResponse,
        examResponse
      ] = await Promise.all([
        supabase
          .from("cours")
          .select("*")
          .order("created_at", { ascending: false }),

        supabase
          .from("matieres")
          .select("*")
          .order("created_at", { ascending: false }),

        supabase
          .from("examens")
          .select("*")
          .order("created_at", { ascending: false })
      ]);

      if (courseResponse.error) throw courseResponse.error;
      if (subjectResponse.error) throw subjectResponse.error;
      if (examResponse.error) throw examResponse.error;

      setCourses(
        (courseResponse.data || []).map(item => ({
          ...item,
          createdAt: item.created_at
        }))
      );

      setSubjects(subjectResponse.data || []);

      setExams(
        (examResponse.data || []).map(item => ({
          ...item,
          createdAt: item.created_at
        }))
      );

      if (user?.id) {
        const {
          data: historyData,
          error: historyError
        } = await supabase
          .from("resultats")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false });

        if (historyError) throw historyError;

        setHistory(
          (historyData || []).map(item => ({
            ...item,
            createdAt: item.created_at
          }))
        );
      }

    } catch (error) {
      console.error("Chargement Supabase :", error);

      alert(
        "Impossible de charger certaines données : " +
        (error.message || "Erreur Supabase")
      );
    }
  }

  useEffect(() => {
  chargerDonnees();
}, [user?.id]);

  /* FILTRES */

  const universities = useMemo(() => {
    return [...new Set([
      ...courses.map(c => c.universite || c.university),
      ...subjects.map(s => s.universite)
    ].filter(Boolean))].sort();
  }, [courses, subjects]);

  const levels = useMemo(() => {
    return [...new Set([
      ...courses.map(c => c.niveau || c.level),
      ...subjects.map(s => s.niveau)
    ].filter(Boolean))].sort();
  }, [courses, subjects]);

  const filieres = useMemo(() => {
    return [...new Set([
      ...courses.map(c => c.filiere || c.track),
      ...subjects.map(s => s.filiere)
    ].filter(Boolean))].sort();
  }, [courses, subjects]);

  const courseSemesters = useMemo(() => {
    return [...new Set([
      ...courses.map(c => c.semestre),
      ...subjects.map(s => s.semestre)
    ].filter(Boolean))].sort((a, b) => {
      const na = Number(normalize(a).match(/\d+/)?.[0] || 0);
      const nb = Number(normalize(b).match(/\d+/)?.[0] || 0);
      return na && nb ? na - nb : String(a).localeCompare(String(b), "fr");
    });
  }, [courses, subjects]);

  const filteredCourses = useMemo(() => {
    const text = normalize(search);

    return courses.filter(course => {
      const subject = subjects.find(item =>
        item.id === (course.matiere_id || course.matiereId)
      );

      const courseTitle = normalize(course.titre || course.title);
      const courseSubject = normalize(
        course.matiere || course.subject || subject?.nom
      );
      const searchableText = normalize([
        course.titre, course.title, course.matiere, course.subject,
        course.universite, course.university, course.filiere, course.track,
        course.niveau, course.level, course.semestre,
        subject?.nom, subject?.universite, subject?.filiere,
        subject?.niveau, subject?.semestre
      ].filter(Boolean).join(" "));

      const matchesSearch = !text ||
        searchableText.includes(text) ||
        courseTitle.includes(text) ||
        courseSubject.includes(text);

      const university = course.universite || course.university || subject?.universite;
      const level = course.niveau || course.level || subject?.niveau;
      const semester = course.semestre || subject?.semestre;

      const matchesUniversity = !filterUniversity ||
        normalize(university) === normalize(filterUniversity);
      const filiere = course.filiere || course.track || subject?.filiere;
      const matchesFiliere = !filterFiliere ||
        normalize(filiere) === normalize(filterFiliere);
      const matchesLevel = !filterLevel ||
        normalize(level) === normalize(filterLevel);
      const matchesSemester = !filterSemester ||
        normalize(semester) === normalize(filterSemester) ||
        (normalize(filterSemester).includes("premier") && /\b(1|premier)\b/.test(normalize(semester))) ||
        (normalize(filterSemester).includes("deuxieme") && /\b(2|deuxieme)\b/.test(normalize(semester)));

      return matchesSearch && matchesUniversity && matchesFiliere && matchesLevel && matchesSemester;
    });
  }, [
    courses,
    subjects,
    search,
    filterUniversity,
    filterFiliere,
    filterLevel,
    filterSemester
  ]);

  const hasActiveCourseSearch = Boolean(
    search.trim() || filterUniversity || filterFiliere || filterLevel || filterSemester
  );

  const searchMatchedSubjects = useMemo(() => {
    const text = normalize(search);

    return subjects.filter(subject => {
      const relatedCourses = courses.filter(course =>
        course.matiere_id === subject.id || course.matiereId === subject.id
      );
      const subjectMatchesText = !text || normalize([
        subject.nom, subject.universite, subject.filiere,
        subject.niveau, subject.semestre
      ].filter(Boolean).join(" ")).includes(text);
      const courseMatchesText = !text || relatedCourses.some(course =>
        normalize([
          course.titre, course.title, course.matiere, course.subject
        ].filter(Boolean).join(" ")).includes(text)
      );
      const matchesUniversity = !filterUniversity ||
        normalize(subject.universite) === normalize(filterUniversity);
      const matchesFiliere = !filterFiliere ||
        normalize(subject.filiere) === normalize(filterFiliere);
      const matchesLevel = !filterLevel ||
        normalize(subject.niveau) === normalize(filterLevel);
      const matchesSemester = !filterSemester ||
        normalize(subject.semestre) === normalize(filterSemester) ||
        (normalize(filterSemester).includes("premier") && /\b(1|premier)\b/.test(normalize(subject.semestre))) ||
        (normalize(filterSemester).includes("deuxieme") && /\b(2|deuxieme)\b/.test(normalize(subject.semestre)));

      return (subjectMatchesText || courseMatchesText) &&
        matchesUniversity && matchesFiliere && matchesLevel && matchesSemester &&
        relatedCourses.length > 0;
    });
  }, [subjects, courses, search, filterUniversity, filterFiliere, filterLevel, filterSemester]);

  const filteredExams = useMemo(() => {
    return exams.filter(exam => {
      const text = normalize(search);

      return (
        (!text ||
          normalize(exam.titre).includes(text) ||
          normalize(exam.matiere).includes(text)) &&
        (!filterUniversity || exam.universite === filterUniversity) &&
        (!filterLevel || exam.niveau === filterLevel) &&
        (!filterSemester || exam.semestre === filterSemester)
      );
    });
  }, [
    exams,
    search,
    filterUniversity,
    filterLevel,
    filterSemester
  ]);

  /* NAVIGATION */


function navigate(id) {
setActive(id);
setMobileMenu(false);
setSelectedSubject(null);
setSearch("");


// Les visiteurs peuvent explorer les rubriques.
// Les actions protégées demanderont une connexion.
}



  /* AJOUTER UNE MATIÈRE */

  async function ajouterMatiere(e) {
    e.preventDefault();

    if (!isAdmin) return;

    if (
      !subjectForm.universite ||
      !subjectForm.filiere ||
      !subjectForm.niveau ||
      !subjectForm.semestre ||
      !subjectForm.nom.trim()
    ) {
      return alert("Complète tous les champs.");
    }

    setBusy(true);

    try {
      const { error } = await supabase
        .from("matieres")
        .insert({
          ...subjectForm,
          nom: subjectForm.nom.trim(),
          created_by: user.id
        });

      if (error) throw error;

      setSubjectForm({
        universite: "",
        filiere: "",
        niveau: "",
        semestre: "",
        nom: ""
      });

      setModal("");
      await chargerDonnees();

      alert("Matière enregistrée avec succès.");

    } catch (error) {
      console.error(error);

      alert(
        `Enregistrement refusé : ${
          error.message || "Erreur Supabase"
        }`
      );

    } finally {
      setBusy(false);
    }
  }

  /* ENVOI PDF ET POWERPOINT VERS BACKBLAZE B2 */

async function envoyerPDF(file) {
  if (!file || !user?.id) {
    throw new Error("Fichier ou utilisateur manquant.");
  }

  const extension = file.name.split(".").pop().toLowerCase();

  const formats = {
    pdf: "application/pdf",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  };

  const contentType = formats[extension];

  if (!contentType) {
    throw new Error("Format refusé. Utilise PDF, PPT ou PPTX.");
  }

  setUploading(true);
  setUploadProgress(0);

  try {
    const {
      data: { session },
      error: sessionError
    } = await supabase.auth.getSession();

    if (sessionError || !session?.access_token) {
      throw new Error("Reconnecte-toi à ton compte administrateur.");
    }

    let response;

    try {
      response = await fetch("https://dn-med-study.vercel.app/api/storage", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          action: "upload",
          fileName: file.name,
          contentType,
          fileSize: file.size
        })
      });
    } catch (error) {
      throw new Error("ÉCHEC API VERCEL : " + error.message);
    }

    const result = await response.json();

    if (!response.ok || !result.uploadUrl || !result.storageKey) {
      throw new Error("ERREUR API VERCEL : " + (result.error || response.status));
    }

    setUploadProgress(25);

    let uploadResponse;

    try {
      uploadResponse = await fetch(result.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": contentType
        },
        body: file
      });
    } catch (error) {
      throw new Error("ÉCHEC BACKBLAZE CORS/CONNEXION : " + error.message);
    }

    if (!uploadResponse.ok) {
      const details = await uploadResponse.text();
      throw new Error("ERREUR BACKBLAZE " + uploadResponse.status + " : " + details);
    }

    setUploadProgress(100);

    return `b2://${result.storageKey}`;

  } finally {
    setUploading(false);
  }
}

  /* PUBLIER UNE OU PLUSIEURS LEÇONS */

async function ajouterLecon(e) {
  e.preventDefault();

  if (!isAdmin) return;

  const subject = subjects.find(
    s => s.id === courseForm.matiereId
  );

  if (!subject) {
    return alert("Sélectionne une matière.");
  }

  const files = lessonFiles;
  const titreManuel = courseForm.titre.trim();

  if (files.length === 0 && !titreManuel) {
    return alert("Ajoute le titre de la leçon.");
  }

  if (files.length === 0 && !courseForm.url.trim()) {
    return alert("Choisis un PDF ou ajoute un lien PDF.");
  }

  if (files.length === 1 && !titreManuel) {
    return alert("Ajoute le titre de la leçon.");
  }

  for (const file of files) {
  const extension = file.name.split(".").pop().toLowerCase();

  const formatAutorise = ["pdf", "ppt", "pptx"].includes(extension);

  if (!formatAutorise) {
    return alert(
      `${file.name} : format refusé. Utilise PDF, PPT ou PPTX.`
    );
  }
  }

  setBusy(true);
  setUploadProgress(0);

  try {
    const payloads = [];

    if (files.length > 0) {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];

        const pdfUrl = await envoyerPDF(file);

        const titreFichier = file.name
          .replace(/\.pdf$/i, "")
          .trim();

        payloads.push({
          titre: files.length === 1
            ? titreManuel
            : titreFichier,
          matiere: subject.nom,
          matiere_id: subject.id,
          universite: subject.universite,
          filiere: subject.filiere,
          niveau: subject.niveau,
          semestre: subject.semestre,
          description: courseForm.description.trim(),
          url: pdfUrl,
          pdf_url: pdfUrl,
          created_by: user.id
        });

        setUploadProgress(
          Math.round(((i + 1) / files.length) * 100)
        );
      }
    } else {
      const pdfUrl = courseForm.url.trim();

      payloads.push({
        titre: titreManuel,
        matiere: subject.nom,
        matiere_id: subject.id,
        universite: subject.universite,
        filiere: subject.filiere,
        niveau: subject.niveau,
        semestre: subject.semestre,
        description: courseForm.description.trim(),
        url: pdfUrl,
        pdf_url: pdfUrl,
        created_by: user.id
      });
    }

    const { error } = await supabase
      .from("cours")
      .insert(payloads);

    if (error) throw error;

    setCourseForm({
      titre: "",
      matiereId: "",
      url: "",
      description: ""
    });

    setLessonFiles([]);
    setUploadProgress(0);
    setModal("");

    await chargerDonnees();

    alert(`${payloads.length} cours publiés avec succès !`);

  } catch (error) {
    console.error("Erreur publication PDF :", error);

    alert(
      `Publication refusée : ${
        error.message ||
        "Vérifie Supabase Storage et les politiques RLS."
      }`
    );

  } finally {
    setBusy(false);
    setUploading(false);
  }
  }

  /* CONFIGURER LE MODÈLE PERMANENT D'EXAMEN */
  async function configurerModeleExamen(e) {
    e.preventDefault();
    if (!isAdmin) return;
    if (!templateSubjectId || !templateFile) {
      return alert("Sélectionne une matière et ajoute son ancien sujet PDF.");
    }
    if (templateFile.type !== "application/pdf") {
      return alert("Le sujet de référence doit être au format PDF.");
    }

    setTemplateBusy(true);
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session?.access_token) throw new Error("Reconnecte-toi à ton compte administrateur.");

      const formData = new FormData();
      formData.append("action", "configure");
      formData.append("subjectId", templateSubjectId);
      formData.append("reference", templateFile);

      const response = await fetch("/api/examens", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: formData
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Impossible d'enregistrer le modèle.");

      const subject = subjects.find(item => item.id === templateSubjectId);
      alert(data.message || `Modèle enregistré pour ${subject?.nom || "la matière"}.`);
      setTemplateSubjectId("");
      setTemplateFile(null);
      setModal("");
    } catch (error) {
      console.error("Configuration du modèle :", error);
      alert(error.message || "Erreur pendant l'enregistrement du modèle.");
    } finally {
      setTemplateBusy(false);
    }
  }

  /* GÉNÉRER PLUSIEURS EXAMENS — API COMMUNE WEB / ANDROID */
  async function genererExamens() {
    if (!generatedSubjectId) return alert("Sélectionne une matière.");
    if (!user) {
      alert("Connecte-toi pour générer des examens.");
      window.location.href = "/connexion";
      return;
    }

    setGeneratingExams(true);
    setGeneratedExams([]);

    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session?.access_token) {
        throw new Error("Reconnecte-toi pour continuer.");
      }

      const token = session.access_token;
      const appelerAPI = async (payload) => {
        const response = await fetch("/api/examens", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.success === false) {
          throw new Error(data.error || `Erreur API (${response.status}).`);
        }
        return data;
      };

      // Étape 1 : créer une tâche persistante sur le serveur.
      const started = await appelerAPI({
        action: "start",
        subjectId: generatedSubjectId,
        count: Number(generatedCount)
      });
      if (!started.jobId) throw new Error("Le serveur n'a pas retourné l'identifiant de génération.");

      const jobId = started.jobId;
      const totalDocuments = Number(started.totalDocuments) || 0;
      if (!totalDocuments) throw new Error("Aucun document de cours à analyser.");

      // Étape 2 : analyser les documents un par un pour éviter les délais d'attente.
      for (let i = 0; i < totalDocuments; i++) {
        const progress = await appelerAPI({ action: "process", jobId });
        if (progress.error) throw new Error(progress.error);
      }

      // Étape 3 : générer chaque examen séparément.
      const results = [];
      const requestedCount = Math.max(1, Math.min(5, Number(generatedCount) || 1));
      for (let i = 0; i < requestedCount; i++) {
        const generated = await appelerAPI({ action: "generate_next", jobId });
        if (generated.exam) results.push(generated.exam);
        else if (Array.isArray(generated.exams)) {
          results.splice(0, results.length, ...generated.exams);
        }
        setGeneratedExams([...results]);
        if (generated.done) break;
      }

      // Récupérer l'état final pour garantir l'affichage de tous les examens sauvegardés.
      const finalStatus = await appelerAPI({ action: "status", jobId });
      const finalExams = Array.isArray(finalStatus.exams) && finalStatus.exams.length
        ? finalStatus.exams
        : results;
      setGeneratedExams(finalExams);
      alert(`${finalExams.length} examen(s) généré(s) avec succès.`);
    } catch (error) {
      console.error("Génération des examens :", error);
      alert(error.message || "Erreur pendant la génération des examens.");
    } finally {
      setGeneratingExams(false);
    }
  }

  /* AJOUTER UN EXAMEN */

  async function ajouterExamen(e) {
    e.preventDefault();

    if (!isAdmin) return;

    if (!examForm.titre || !examForm.matiere || !examForm.url) {
      return alert(
        "Le titre, la matière et le lien du sujet sont obligatoires."
      );
    }

    if (!examForm.url.startsWith("https://")) {
      return alert("Le lien du sujet doit commencer par https://");
    }

    if (
      examForm.correctionUrl &&
      !examForm.correctionUrl.startsWith("https://")
    ) {
      return alert(
        "Le lien de correction doit commencer par https://"
      );
    }

    setBusy(true);

    try {
      const { error } = await supabase
        .from("examens")
        .insert({
          titre: examForm.titre,
          universite: examForm.universite,
          filiere: examForm.filiere,
          niveau: examForm.niveau,
          semestre: examForm.semestre,
          matiere: examForm.matiere,
          annee: examForm.annee,
          url: examForm.url,
          correction_url: examForm.correctionUrl,
          created_by: user.id
        });

      if (error) throw error;

      setExamForm({
        titre: "",
        universite: "",
        filiere: "",
        niveau: "",
        semestre: "",
        matiere: "",
        annee: "",
        url: "",
        correctionUrl: ""
      });

      setModal("");
      await chargerDonnees();

      alert("Examen publié avec succès.");

    } catch (error) {
      console.error(error);

      alert(
        `Enregistrement refusé : ${
          error.message || "Erreur Supabase"
        }`
      );

    } finally {
      setBusy(false);
    }
  }

  /* SUPPRESSION */

  async function supprimerElement(table, id) {
    if (!isAdmin) return;

    const tablesAutorisees = [
      "cours",
      "matieres",
      "examens"
    ];

    if (!tablesAutorisees.includes(table)) {
      return alert("Table non autorisée.");
    }

    if (!confirm("Confirmer la suppression ?")) return;

    try {
      const { error } = await supabase
        .from(table)
        .delete()
        .eq("id", id);

      if (error) throw error;

      await chargerDonnees();

    } catch (error) {
      console.error(error);

      alert(
        "Suppression impossible. Vérifie les politiques Supabase."
      );
    }
  }

  /* OUVRIR UN COURS */

async function ouvrirCours(course) {

  if (!user) {
    alert("Connecte-toi ou crée un compte pour ouvrir ce cours.");
    window.location.href = "/connexion";
    return;
  }

  const url = getCourseUrl(course);

  if (!url) {
    return alert("Aucun document disponible.");
  }

  try {
    const urlSecurisee = await resoudreUrlCours(url);
    setPdfOuvert(urlSecurisee);
  } catch (error) {
    alert(error.message || "Impossible d'ouvrir ce document.");
  }
}
  
  /* TÉLÉCHARGER UN COURS */


async function telechargerCours(course) {

  if (!user) {
    alert("Connecte-toi ou crée un compte pour télécharger ce cours.");
    window.location.href = "/connexion";
    return;
  }

  const url = getCourseUrl(course);

  if (!url) {
    return alert("Aucun document disponible.");
  }

  try {
    const urlSecurisee = await resoudreUrlCours(url);
    const response = await fetch(urlSecurisee);

    if (!response.ok) {
      throw new Error("Téléchargement impossible.");
    }

    const blob = await response.blob();
    const lien = document.createElement("a");
    const urlTemporaire = URL.createObjectURL(blob);

    lien.href = urlTemporaire;
    const extension = url.split(/[?#]/)[0].split(".").pop();
    lien.download = `${course.titre || "cours"}.${extension || "pdf"}`;

    document.body.appendChild(lien);
    lien.click();
    lien.remove();

    setTimeout(() => URL.revokeObjectURL(urlTemporaire), 1000);

  } catch (error) {
    console.error("Erreur téléchargement :", error);
    alert(error.message || "Impossible de télécharger ce document. Réessaie.");
  }
}



  /* ASSISTANT IA */

  async function lancerIA(e) {
    e.preventDefault();

    if (!user) {
      alert("Connecte-toi ou crée un compte pour utiliser l'Assistant IA.");
      window.location.href = "/connexion";
      return;
    }
    if (!aiFile) return alert("Sélectionne un document.");

    const MAX_AI_FILE_SIZE = 50 * 1024 * 1024;
    if (aiFile.size > MAX_AI_FILE_SIZE) {
      return alert("Le document dépasse la limite de 50 Mo.");
    }

    setBusy(true);
    setAiResult("");
    setAiSources([]);

    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session?.access_token) {
        throw new Error("Session expirée. Reconnecte-toi.");
      }

      // 1) Demander une URL Backblaze temporaire. Le fichier ne transite pas par Vercel.
      const storageResponse = await fetch("/api/storage", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          action: "ai-upload",
          fileName: aiFile.name,
          contentType: aiFile.type || "application/pdf",
          fileSize: aiFile.size
        })
      });
      const storageData = await storageResponse.json().catch(() => ({}));
      if (!storageResponse.ok || !storageData.uploadUrl || !storageData.storageKey) {
        throw new Error(storageData.error || "Impossible de préparer l'envoi vers Backblaze.");
      }

      // 2) Envoyer le fichier directement vers Backblaze B2.
      const uploadResponse = await fetch(storageData.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": aiFile.type || "application/pdf" },
        body: aiFile
      });
      if (!uploadResponse.ok) {
        const details = await uploadResponse.text().catch(() => "");
        throw new Error(`Échec du transfert Backblaze (${uploadResponse.status}). ${details}`);
      }

      // 3) Envoyer uniquement les métadonnées à Vercel, jamais les 50 Mo.
      const iaResponse = await fetch("/api/ia", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          action: aiAction,
          storageKey: storageData.storageKey,
          fileName: aiFile.name,
          contentType: aiFile.type || "application/pdf",
          question: aiQuestion.trim()
        })
      });
      const data = await iaResponse.json().catch(async () => ({
        error: (await iaResponse.text().catch(() => "Réponse serveur illisible."))
      }));
      if (!iaResponse.ok) throw new Error(data.error || "Erreur pendant l'analyse IA.");

      const result = data.resultat || data.result || data.reponse || data.text || data.contenu || JSON.stringify(data);
      setAiResult(result);
      setAiResultAction(aiAction);
      setAiSources(Array.isArray(data.sources) ? data.sources : []);

      if (user?.id) {
        const { error } = await supabase.from("resultats").insert({
          user_id: user.id,
          titre: aiFile.name,
          type: aiAction,
          resultat: result
        });
        if (error) console.error("Enregistrement du résultat impossible :", error);
        else await chargerDonnees();
      }
    } catch (error) {
      console.error("Erreur Assistant IA :", error);
      alert(error.message || "Une erreur est survenue pendant l'analyse.");
    } finally {
      setBusy(false);
    }
  }

  /* HISTORIQUE ET COPIE */

  function ouvrirResultat(item) {
    setAiResult(item.resultat || item.contenu || "");
    setAiResultAction(item.type === "question" ? "question" : item.type);
    setAiSources([]);
    setActive("ai");
  }

  async function copierResultat() {
    try {
      await navigator.clipboard.writeText(aiResult);
      alert("Résultat copié.");
    } catch {
      alert("Impossible de copier le résultat.");
    }
  }

  /* DÉCONNEXION */

  async function deconnexion() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error("Erreur déconnexion :", error);
      alert("Impossible de se déconnecter.");
      return;
    }

    window.location.href = "/connexion";
  }

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="brand-mark">DN</div>
        <LoaderCircle className="spin" size={28} />
        <p>Préparation de ton espace d'études...</p>
      </div>
    );
  }

  /* =====================================================
     PRÉPARATION DE L'INTERFACE
  ===================================================== */

  const actionLabels = {
    resume: "Résumé du cours",
    qcm: "QCM",
    flashcards: "Flashcards",
    question: "Réponse à une question"
  };

  // La navigation par année et semestre doit partir de toutes les matières.
  // Les filtres de recherche sont déjà appliqués dans searchMatchedSubjects.
  const availableSubjects = subjects;

  const visibleCourses = selectedSubject
  ? filteredCourses.filter(course =>
      course.matiere_id === selectedSubject.id ||
      course.matiereId === selectedSubject.id
    )
  : filteredCourses;



  const pageTitle = {
    home: "Tableau de bord",
    courses: "Mes cours",
    revision: "Révisions",
    exams: "Examens",
    ai: "Assistant IA",
    patient: "Patient virtuel",
    anatomie: "Anatomie 3D",
    admin: "Administration",
    settings: "Paramètres"
  };

  const navItems = [
  ...NAVIGATION,
  { id: "anatomie", label: "Anatomie 3D", icon: Activity },
  ...(isAdmin
    ? [{ id: "admin", label: "Administration", icon: ShieldCheck }]
    : []),
  { id: "settings", label: "Paramètres", icon: Settings }
];

  /* =====================================================
     AFFICHAGE
  ===================================================== */

  return (
    <main className={`app-shell ${dark ? "dark-mode" : ""}`}>

      {/* SIDEBAR DESKTOP */}

      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">DN</div>

          <div>
            <strong>DN MED STUDY</strong>
            <span>Ton espace de réussite</span>
          </div>
        </div>

        <div className="sidebar-label">MENU PRINCIPAL</div>

        <nav className="side-navigation">
          {navItems.map(item => {
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                className={`nav-item ${active === item.id ? "active" : ""}`}
                onClick={() => navigate(item.id)}
              >
                <Icon size={19} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-profile">
            <div className="avatar">
              {displayName.charAt(0).toUpperCase()}
            </div>

            <div>
              <strong>{displayName}</strong>
              <span>{isAdmin ? "Administrateur" : "Étudiant"}</span>
            </div>
          </div>
        </div>
      </aside>

      {/* CONTENU PRINCIPAL */}

      <div className="main-area">

        {/* TOPBAR */}

        <header className="topbar">

          <button
            className="mobile-menu-button"
            onClick={() => setMobileMenu(!mobileMenu)}
          >
            {mobileMenu ? <X size={20} /> : <Menu size={20} />}
          </button>

          <div className="topbar-title">
            <span>DN MED STUDY / ESPACE ÉTUDIANT</span>
            <strong>{pageTitle[active] || "DN MED STUDY"}</strong>
          </div>

          <div className="topbar-right">
            <button
              className="icon-button"
              onClick={() => setDark(!dark)}
              title="Changer le thème"
            >
              {dark ? <Eye size={18} /> : <RefreshCw size={18} />}
            </button>

            <div className="topbar-avatar">
              {displayName.charAt(0).toUpperCase()}
            </div>
          </div>

        </header>

        {/* MENU MOBILE */}

        {mobileMenu && (
          <div className="mobile-dropdown">
            {navItems.map(item => {
              const Icon = item.icon;

              return (
                <button
                  key={item.id}
                  onClick={() => navigate(item.id)}
                >
                  <Icon size={18} />
                  {item.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="page-wrapper">
          <div className="page-content">

            {/* =========================================
                ACCUEIL
            ========================================= */}

            {active === "home" && (
              <>
                <div className="welcome-card">
                  <div>
                    <div className="welcome-label">
                      BIENVENUE SUR TON ESPACE
                    </div>

                    <h2>Bonjour, {displayName} 👋</h2>

                    <p>
                      Organise tes cours, prépare tes examens
                      et progresse chaque jour avec DN MED STUDY.
                    </p>

                    <button onClick={() => navigate("courses")}>
                      <BookOpen size={16} />
                      Explorer mes cours
                    </button>
                  </div>

                  <div className="welcome-icon">
                    <Stethoscope size={100} />
                  </div>
                </div>

                <div className="stats-grid">

                  <div className="stat-card">
                    <IconTile
                      icon={BookOpen}
                      color="#2563EB"
                      background="#EAF1FF"
                    />

                    <div>
                      <strong>{courses.length}</strong>
                      <span>Cours disponibles</span>
                    </div>
                  </div>

                  <div className="stat-card">
                    <IconTile
                      icon={Layers}
                      color="#7C3AED"
                      background="#F1EAFE"
                    />

                    <div>
                      <strong>{subjects.length}</strong>
                      <span>Matières</span>
                    </div>
                  </div>

                  <div className="stat-card">
                    <IconTile
                      icon={ClipboardList}
                      color="#0891B2"
                      background="#E4F7FB"
                    />

                    <div>
                      <strong>{exams.length}</strong>
                      <span>Examens disponibles</span>
                    </div>
                  </div>

                  <div className="stat-card">
                    <IconTile
                      icon={History}
                      color="#059669"
                      background="#E7F8EF"
                    />

                    <div>
                      <strong>{history.length}</strong>
                      <span>Révisions effectuées</span>
                    </div>
                  </div>

                </div>

                <section className="content-section">
                  <div className="section-heading">
                    <div>
                      <h2>Outils d'apprentissage</h2>
                      <p>
                        Les outils pour améliorer tes révisions.
                      </p>
                    </div>
                  </div>

                  <div className="tools-grid">
                    {TOOLS.map(tool => {
                      const Icon = tool.icon;

                      return (
                        <button
                          className="tool-card"
                          key={tool.id}
                          onClick={() => {
                            setAiAction(tool.id);
                            navigate("ai");
                          }}
                        >
                          <IconTile
                            icon={Icon}
                            color={tool.color}
                            background={tool.background}
                          />

                          <h3>{tool.title}</h3>
                          <p>{tool.description}</p>

                          <span className="tool-arrow">
                            Commencer
                            <ChevronRight size={15} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="content-section">
                  <div className="section-heading">
                    <div>
                      <h2>Activités récentes</h2>
                      <p>Retrouve tes dernières révisions.</p>
                    </div>

                    <button
                      className="text-button"
                      onClick={() => navigate("revision")}
                    >
                      Tout voir
                      <ChevronRight size={15} />
                    </button>
                  </div>

                  {history.length === 0 ? (
                    <EmptyState
                      icon={History}
                      title="Aucune activité récente"
                      description="Tes révisions apparaîtront ici."
                    />
                  ) : (
                    <div className="history-list">
                      {history.slice(0, 4).map(item => (
                        <div className="history-item" key={item.id}>
                          <IconTile
                            icon={FileCheck}
                            color="#059669"
                            background="#E7F8EF"
                            size={21}
                          />

                          <div className="history-info">
                            <strong>{item.titre}</strong>
                            <span>
                              {actionLabels[item.type] || item.type}
                            </span>
                          </div>

                          <span className="history-date">
                            {formatDate(item.createdAt)}
                          </span>

                          <button
                            className="icon-button"
                            onClick={() => ouvrirResultat(item)}
                          >
                            <Eye size={17} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
{active === "patient" && (
  <PatientVirtuel />
)}

{active === "anatomie" && (
  <Anatomie3D />
)}

            {/* =========================================
                MES COURS
            ========================================= */}

            {active === "courses" && (
  <>
    <SectionTitle
      eyebrow="BIBLIOTHÈQUE"
      title="Mes cours"
      description="Retrouve tes cours par année, semestre et matière."
      action={
        isAdmin && (
          <button
            className="primary-button"
            onClick={() => setModal("course")}
          >
            <Plus size={17} />
            Publier un cours
          </button>
        )
      }
    />

    {/* RECHERCHE ET FILTRES */}

    <div className="filter-panel">
      <div className="search-box">
        <Search size={18} />

        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Rechercher un cours ou une matière..."
        />
      </div>

      <div className="filters-row">
        <select
          value={filterUniversity}
          onChange={e => setFilterUniversity(e.target.value)}
        >
          <option value="">Toutes les universités</option>
          {universities.map(value => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>

        <select
          value={filterFiliere}
          onChange={e => setFilterFiliere(e.target.value)}
        >
          <option value="">Toutes les filières</option>
          {filieres.map(value => (
            <option key={value} value={value}>{value}</option>
          ))}
        </select>

        <select
          value={filterLevel}
          onChange={e => setFilterLevel(e.target.value)}
        >
          <option value="">Tous les niveaux</option>
          {levels.map(value => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>

        <select
          value={filterSemester}
          onChange={e => setFilterSemester(e.target.value)}
        >
          <option value="">Tous les semestres</option>
          {courseSemesters.map(value => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>
    </div>

    {/* NAVIGATION ANNÉES ET SEMESTRES */}

    {!selectedSubject && (
      <section className="content-section">

        {hasActiveCourseSearch ? (
          <>
            <div className="section-heading">
              <div>
                <h2>Résultats de recherche</h2>
                <p>{searchMatchedSubjects.length} matière(s) trouvée(s) · {filteredCourses.length} cours correspondant(s)</p>
              </div>
              <button
                className="secondary-button"
                onClick={() => {
                  setSearch("");
                  setFilterUniversity("");
                  setFilterFiliere("");
                  setFilterLevel("");
                  setFilterSemester("");
                  setSelectedSubject(null);
                  setSelectedYear(null);
                  setSelectedSemester(null);
                }}
              >
                Effacer la recherche
              </button>
            </div>

            {searchMatchedSubjects.length === 0 ? (
              <EmptyState
                icon={Search}
                title="Aucun cours trouvé"
                description="Essaie un autre titre, une autre matière ou modifie les filtres."
              />
            ) : (
              <div className="subjects-grid">
                {searchMatchedSubjects.map(subject => {
                  const count = filteredCourses.filter(course =>
                    course.matiere_id === subject.id || course.matiereId === subject.id
                  ).length;

                  return (
                    <button
                      className="subject-card"
                      key={subject.id}
                      onClick={() => setSelectedSubject(subject)}
                    >
                      <IconTile icon={BookMarked} color="#2563EB" background="#EAF1FF" />
                      <h3>{subject.nom}</h3>
                      <p>{subject.universite} · {subject.niveau}</p>
                      <span>{subject.semestre}</span>
                      <small>{count} cours correspondant(s)</small>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        ) : !selectedYear ? (
          <>
            <div className="section-heading">
              <div>
                <h2>Choisir une année</h2>
                <p>Sélectionne ton année d'études.</p>
              </div>
            </div>

            <div className="subjects-grid">
              {[
                "Première année",
                "Deuxième année",
                "Troisième année",
                "Quatrième année",
                "Cinquième année",
                "Sixième année"
              ].map((year, index) => (
                <button
                  className={`subject-card year-card year-card-${index + 1}`}
                  key={year}
                  onClick={() => {
                    setSelectedYear(index + 1);
                    setSelectedSemester(null);
                  }}
                >
                  <span className="year-watermark">0{index + 1}</span>
                  <span className="year-symbol"><GraduationCap size={31} strokeWidth={1.8} /></span>
                  <span className="year-kicker">PARCOURS MÉDICAL</span>
                  <h3>{year}</h3>
                  <span className="year-meta">2 semestres <span>→</span></span>
                </button>
              ))}
            </div>
          </>
        ) : !selectedSemester ? (
          <>
            <button
              className="back-button"
              onClick={() => setSelectedYear(null)}
            >
              <ArrowLeft size={16} />
              Retour aux années
            </button>

            <div className="section-heading">
              <div>
                <h2>Année {selectedYear}</h2>
                <p>Choisis ton semestre.</p>
              </div>
            </div>

            <div className="subjects-grid">
              {[1, 2].map(number => {
                const semesterNumber =
                  (selectedYear - 1) * 2 + number;

                return (
                  <button
                    className={`subject-card semester-card semester-card-${number}`}
                    key={semesterNumber}
                    onClick={() => setSelectedSemester(semesterNumber)}
                  >
                    <span className="semester-orbit" />
                    <span className="semester-symbol"><Layers size={28} strokeWidth={1.8} /></span>
                    <span className="semester-kicker">ANNÉE {selectedYear}</span>
                    <strong className="semester-number">0{number}</strong>
                    <h3>Semestre {semesterNumber}</h3>
                    <span className="semester-meta">Explorer les matières <span>→</span></span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <button
              className="back-button"
              onClick={() => setSelectedSemester(null)}
            >
              <ArrowLeft size={16} />
              Retour aux semestres
            </button>

            <div className="section-heading">
              <div>
                <h2>Semestre {selectedSemester}</h2>
                <p>Choisis une matière pour consulter ses leçons.</p>
              </div>
            </div>

            <div className="subjects-grid">
              {availableSubjects
  .filter(subject => {
    const nettoyer = valeur =>
      String(valeur ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();

    const niveau = nettoyer(subject.niveau);
    const semestre = nettoyer(subject.semestre);

    const correspondancesAnnees = [
      "premiere annee",
      "deuxieme annee",
      "troisieme annee",
      "quatrieme annee",
      "cinquieme annee",
      "sixieme annee"
    ];

    const indexAnnee = correspondancesAnnees.findIndex(
      annee => niveau.includes(annee)
    );

    const anneeNumero =
      Number(niveau.match(/\d+/)?.[0]) ||
      (indexAnnee !== -1 ? indexAnnee + 1 : 0);

    let numeroSemestre = 0;

    if (semestre.includes("premier")) {
      numeroSemestre = 1;
    } else if (semestre.includes("deuxieme")) {
      numeroSemestre = 2;
    } else {
      numeroSemestre =
        Number(semestre.match(/\d+/)?.[0]) || 0;
    }

    const semestreGlobal =
      numeroSemestre === 1 || numeroSemestre === 2
        ? (anneeNumero - 1) * 2 + numeroSemestre
        : numeroSemestre;

    return (
      anneeNumero === selectedYear &&
      semestreGlobal === selectedSemester
    );
  })
  .filter(subject =>
    !search ||
    normalize(subject.nom).includes(normalize(search))
  )
                .map(subject => {
                  const count = courses.filter(course =>
                    course.matiere_id === subject.id ||
                    course.matiereId === subject.id
                  ).length;
                  const visual = getSubjectVisual(subject.nom);

                  return (
                    <div
                      className="subject-card specialty-card"
                      data-theme={visual.theme}
                      key={subject.id}
                    >
                      <button
                        className="subject-main specialty-main"
                        onClick={() => setSelectedSubject(subject)}
                      >
                        <span className="specialty-art" aria-hidden="true">
                          <span className="specialty-emoji">{visual.emoji}</span>
                          <span className="specialty-orbit" />
                        </span>
                        <span className="specialty-label">{visual.label}</span>
                        <h3>{subject.nom}</h3>
                        <p>{subject.universite || "Formation médicale"} · {subject.niveau}</p>
                        <span className="specialty-semester">{subject.semestre}</span>
                      </button>

                      <div className="subject-footer specialty-footer">
                        <span>{count} cours disponibles</span>
                        <span className="specialty-arrow"><ChevronRight size={17} /></span>
                      </div>

                      {isAdmin && (
                        <button
                          className="delete-subject"
                          title="Supprimer la matière"
                          onClick={() =>
                            supprimerElement("matieres", subject.id)
                          }
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </>
        )}
      </section>
    )}

    {/* AFFICHAGE DES LEÇONS */}

    {selectedSubject && (
      <>
        <button
          className="back-button"
          onClick={() => setSelectedSubject(null)}
        >
          <ArrowLeft size={16} />
          Retour aux matières
        </button>

        <section className="content-section">
          <div className="section-heading">
            <div>
              <h2>Cours : {selectedSubject.nom}</h2>
              <p>
                {selectedSubject.universite} ·
                {selectedSubject.niveau} ·
                {selectedSubject.semestre}
              </p>
            </div>
          </div>

          {filteredCourses.filter(course =>
            course.matiere_id === selectedSubject.id ||
            course.matiereId === selectedSubject.id
          ).length === 0 ? (
            <EmptyState
              icon={FileText}
              title="Aucun cours trouvé"
              description="Aucune leçon ne correspond à cette recherche."
            />
          ) : (
            <div className="lesson-list lesson-grid">
              {filteredCourses
                .filter(course =>
                  course.matiere_id === selectedSubject.id ||
                  course.matiereId === selectedSubject.id
                )
                .map(course => (
                  <div
                    className="lesson-card"
                    key={course.id}
                  >
                    <IconTile
                      icon={FileText}
                      color="#DC2626"
                      background="#FEECEC"
                      size={23}
                    />

                    <div className="lesson-info">
                      <h3>{course.titre}</h3>

                      <p>
                        {course.matiere} · {course.niveau}
                        {course.semestre
                          ? ` · ${course.semestre}`
                          : ""}
                      </p>

                      {course.description && (
                        <p>{course.description}</p>
                      )}
                    </div>

                    <div className="lesson-actions">
                      <button
                        className="primary-button"
                        onClick={() => ouvrirCours(course)}
                      >
                        <ExternalLink size={15} />
                        Ouvrir
                      </button>

                      <button
                        className="outline-button"
                        onClick={() => telechargerCours(course)}
                      >
                        <Download size={15} />
                        Télécharger
                      </button>
                    </div>

                    {isAdmin && (
                      <button
                        className="icon-button danger"
                        onClick={() =>
                          supprimerElement("cours", course.id)
                        }
                      >
                        <Trash2 size={17} />
                      </button>
                    )}
                  </div>
                ))}
            </div>
          )}
        </section>
      </>
    )}
  </>
)}


            {/* =========================================
                EXAMENS
            ========================================= */}

            {active === "exams" && (
              <>
                <SectionTitle
                  eyebrow="ENTRAÎNEMENT"
                  title="Examens"
                  description="Prépare-toi avec les sujets des années précédentes."
                  action={
                    isAdmin && (
                      <button
                        className="primary-button"
                        onClick={() => setModal("exam")}
                      >
                        <Plus size={17} />
                        Ajouter un examen
                      </button>
                    )
                  }
                />

                <div className="settings-card" style={{ marginBottom: 20 }}>
                  <div className="settings-row" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
                    <div style={{ flex: "1 1 230px" }}>
                      <strong>Générer des examens blancs</strong>
                      <p>Les sujets sont créés à partir de tous les cours PDF de la matière et respectent le modèle enregistré par l'administrateur.</p>
                    </div>
                    <label className="field" style={{ flex: "1 1 210px" }}>
                      <span>Matière</span>
                      <select value={generatedSubjectId} onChange={e => setGeneratedSubjectId(e.target.value)}>
                        <option value="">Sélectionner une matière</option>
                        {subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.nom} — {subject.niveau || ""}</option>)}
                      </select>
                    </label>
                    <label className="field" style={{ flex: "0 1 130px" }}>
                      <span>Nombre de sujets</span>
                      <select value={generatedCount} onChange={e => setGeneratedCount(e.target.value)}>
                        {[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value} examen{value > 1 ? "s" : ""}</option>)}
                      </select>
                    </label>
                    <button className="primary-button" type="button" onClick={genererExamens} disabled={generatingExams}>
                      {generatingExams ? "Génération en cours..." : "Générer"}
                    </button>
                  </div>
                  {generatingExams && <p style={{ marginTop: 12, color: "#2563EB", fontSize: 13 }}>Analyse du programme complet et création de sujets différents. Cela peut prendre quelques instants.</p>}
                </div>

                {generatedExams.length > 0 && (
                  <div className="generated-exam-list" style={{ marginBottom: 24 }}>
                    <SectionTitle eyebrow="NOUVEAUX SUJETS" title={`${generatedExams.length} examen(s) généré(s)`} description="Les corrigés sont accessibles sous chaque sujet." />
                    {generatedExams.map((exam, index) => {
                      const sections = Array.isArray(exam.sections) ? exam.sections : [];
                      const flatQuestions = Array.isArray(exam.questions) ? exam.questions : [];
                      const nestedQuestions = sections.flatMap(section => Array.isArray(section.questions) ? section.questions : []);
                      const questions = nestedQuestions.length ? nestedQuestions : flatQuestions;
                      const displaySections = sections.length
                        ? sections.map((section, sectionIndex) => ({
                            ...section,
                            questions: Array.isArray(section.questions) && section.questions.length
                              ? section.questions
                              : (sectionIndex === 0 && !nestedQuestions.length ? flatQuestions : [])
                          }))
                        : [{ title: "Questions", questions }];
                      const printExam = (event) => {
                        const card = event.currentTarget.closest(".exam-print-target");
                        if (!card) return;
                        document.body.classList.add("printing-single-exam");
                        card.classList.add("is-printing-exam");
                        const correctionDetails = Array.from(card.querySelectorAll(".exam-correction"));
                        const previousOpenStates = correctionDetails.map(detail => detail.open);
                        correctionDetails.forEach(detail => { detail.open = true; });
                        const cleanup = () => {
                          document.body.classList.remove("printing-single-exam");
                          card.classList.remove("is-printing-exam");
                          correctionDetails.forEach((detail, detailIndex) => { detail.open = previousOpenStates[detailIndex]; });
                          window.removeEventListener("afterprint", cleanup);
                        };
                        window.addEventListener("afterprint", cleanup);
                        window.print();
                        setTimeout(cleanup, 1500);
                      };
                      return (
                        <article className="exam-card exam-print-target" key={`${exam.title || "exam"}-${index}`} style={{ marginBottom: 22 }}>
                          <div className="exam-print-heading">
                            <div className="exam-top"><IconTile icon={FileCheck} color="#2563EB" background="#EAF1FF" /><span className="exam-year">SUJET INÉDIT {index + 1}</span></div>
                            <h3>{exam.title || `Examen blanc ${index + 1}`}</h3>
                            <p>{exam.instructions || "Lisez attentivement chaque question et répondez directement sur votre copie."}</p>
                            <div className="exam-details"><span>Durée : {exam.duration || "Selon le modèle"}</span><span>Barème : {exam.total_points ?? "Selon le modèle"} points</span></div>
                          </div>
                          <div className="exam-print-content">
                            {displaySections.map((section, sectionIndex) => (
                              <section className="exam-question-section" key={sectionIndex}>
                                <h4>{section.title || `Partie ${sectionIndex + 1}`}</h4>
                                {section.type && <div className="exam-section-type">{section.type}</div>}
                                {(section.questions || []).map((question, qIndex) => (
                                  <div className="exam-question" key={qIndex}>
                                    <strong className="exam-question-title">{question.number || qIndex + 1}. {question.question || question.enonce}</strong>
                                    {question.options && <ul className="exam-options">{Object.entries(question.options).map(([letter, option]) => <li key={letter}><b>{letter}.</b> {option}</li>)}</ul>}
                                    <details className="exam-correction" style={{ marginTop: 9 }}><summary>Voir le corrigé</summary><p><b>Réponse : </b>{(question.correct_answers || question.correctAnswers || []).join(", ") || "Voir explication"}</p><p>{question.correction || question.explanation || "Correction non fournie."}</p></details>
                                  </div>
                                ))}
                              </section>
                            ))}
                            {Array.isArray(exam.coverage) && exam.coverage.length > 0 && <div className="exam-coverage"><b>Notions évaluées :</b> {exam.coverage.join(" · ")}</div>}
                          </div>
                          <div className="exam-print-footer">DN Med Study · Sujet d'entraînement universitaire</div>
                          <button className="outline-button exam-print-button" type="button" onClick={printExam} style={{ marginTop: 18 }}><Download size={15} /> Imprimer / Enregistrer en PDF</button>
                        </article>
                      );
                    })}
                  </div>
                )}

                <div className="filter-panel">

                  <div className="search-box">
                    <Search size={18} />

                    <input
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      placeholder="Rechercher un examen..."
                    />
                  </div>

                  <div className="filters-row">
                    <select
                      value={filterUniversity}
                      onChange={e => setFilterUniversity(e.target.value)}
                    >
                      <option value="">Toutes les universités</option>

                      {universities.map(value => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>

                    <select
                      value={filterLevel}
                      onChange={e => setFilterLevel(e.target.value)}
                    >
                      <option value="">Tous les niveaux</option>

                      {levels.map(value => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>

                    <select
                      value={filterSemester}
                      onChange={e => setFilterSemester(e.target.value)}
                    >
                      <option value="">Tous les semestres</option>

                      {semesters.map(value => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {filteredExams.length === 0 ? (
                  <EmptyState
                    icon={ClipboardList}
                    title="Aucun examen disponible"
                    description="Les sujets publiés apparaîtront ici."
                  />
                ) : (
                  <div className="exams-grid">
                    {filteredExams.map(exam => (
                      <div className="exam-card" key={exam.id}>
                        <div className="exam-top">
                          <IconTile
                            icon={FileCheck}
                            color="#2563EB"
                            background="#EAF1FF"
                          />

                          <span className="exam-year">
                            {exam.annee || "Année non précisée"}
                          </span>
                        </div>

                        <h3>{exam.titre}</h3>
                        <p>{exam.matiere}</p>

                        <div className="exam-details">
                          <span>{exam.niveau}</span>
                          <span>{exam.semestre}</span>
                        </div>

                        <div className="exam-actions">
                          <a
                            className="primary-button"
                            href={exam.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <FileText size={15} />
                            Voir le sujet
                          </a>

                          {exam.correction_url || exam.correctionUrl ? (
                            <a
                              className="outline-button"
                              href={exam.correction_url || exam.correctionUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <CheckCircle2 size={15} />
                              Voir la correction
                            </a>
                          ) : (
                            <span className="no-correction">
                              Correction non disponible
                            </span>
                          )}
                        </div>

                        {isAdmin && (
                          <button
                            className="delete-exam"
                            onClick={() =>
                              supprimerElement("examens", exam.id)
                            }
                          >
                            <Trash2 size={15} />
                            Supprimer
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* =========================================
                RÉVISIONS ET HISTORIQUE
            ========================================= */}

            {active === "revision" && (
              <>
                <SectionTitle
                  eyebrow="PROGRESSION"
                  title="Mes révisions"
                  description="Retrouve les contenus générés par ton assistant IA."
                />

                {history.length === 0 ? (
                  <EmptyState
                    icon={Brain}
                    title="Aucune révision enregistrée"
                    description="Utilise l'assistant IA pour commencer."
                  />
                ) : (
                  <div className="history-list">
                    {history.map(item => (
                      <div className="history-item" key={item.id}>
                        <IconTile
                          icon={FileCheck}
                          color="#059669"
                          background="#E7F8EF"
                          size={21}
                        />

                        <div className="history-info">
                          <strong>{item.titre}</strong>

                          <span>
                            {actionLabels[item.type] || item.type}
                          </span>
                        </div>

                        <span className="history-date">
                          {formatDate(item.createdAt)}
                        </span>

                        <button
                          className="outline-button"
                          onClick={() => ouvrirResultat(item)}
                        >
                          <Eye size={15} />
                          Consulter
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* =========================================
                ASSISTANT IA
            ========================================= */}

            {active === "ai" && (
              <>
                <SectionTitle
                  eyebrow="INTELLIGENCE ARTIFICIELLE"
                  title="Assistant IA"
                  description="Transforme tes documents en outils de révision."
                />

                <div className="ai-container">

                  <div className="ai-intro">
                    <div className="ai-logo">
                      <Sparkles size={28} />
                    </div>

                    <div>
                      <h2>Ton assistant d'apprentissage</h2>

                      <p>
                        Importe un cours PDF et choisis ce que tu souhaites générer.
                      </p>
                    </div>
                  </div>

                  <form onSubmit={lancerIA}>

                    <label className="upload-area">
                      <Upload size={30} />

                      <strong>
                        {aiFile
                      ? aiFile.name
                     : "Importer un cours ou document"}
                      </strong>

                      <span>
                      Formats acceptés : PDF, PPT, PPTX, DOC, DOCX et TXT.
                      </span>

                      <input
                      type="file"
                      accept=".pdf,.ppt,.pptx,.doc,.docx,.txt,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                        hidden
                        onChange={e => {
                          setAiFile(e.target.files?.[0] || null);
                          setAiResult("");
                        }}
                      />
                    </label>

                    <div className="ai-actions">
                      {[
                        {
                          id: "resume",
                          label: "Résumé",
                          icon: FileText
                        },
                        {
                          id: "qcm",
                          label: "QCM",
                          icon: ClipboardList
                        },
                        {
                          id: "flashcards",
                          label: "Flashcards",
                          icon: Layers
                        },
                        {
                          id: "question",
                          label: "Poser une question",
                          icon: Brain
                        }
                      ].map(action => {
                        const Icon = action.icon;

                        return (
                          <button
                            type="button"
                            key={action.id}
                            className={`ai-action ${
                              aiAction === action.id ? "selected" : ""
                            }`}
                            onClick={() => setAiAction(action.id)}
                          >
                            <Icon size={16} />
                            {action.label}
                          </button>
                        );
                      })}
                    </div>

                    {aiAction === "question" && (
                      <label className="field">
                        <span>Ta question</span>

                        <textarea
                          value={aiQuestion}
                          onChange={e => setAiQuestion(e.target.value)}
                          placeholder="Écris ta question sur le cours..."
                        />
                      </label>
                    )}

                    <button
                      type="submit"
                      className="primary-button ai-submit"
                      disabled={busy || !aiFile}
                    >
                      {busy ? (
                        <>
                          <LoaderCircle className="spin" size={18} />
                          Analyse en cours...
                        </>
                      ) : (
                        <>
                          <Sparkles size={17} />
                          Générer maintenant
                        </>
                      )}
                    </button>

                  </form>

                  {aiResult && (
                    <div className="ai-result">
                      <div className="result-header">
                        <h2>Résultat</h2>

                        <button
                          className="outline-button"
                          onClick={copierResultat}
                        >
                          <Download size={15} />
                          Copier
                        </button>
                      </div>

                      {aiResultAction === "qcm" ? (
                        <QCMResult content={aiResult} />
                      ) : (
                        <StudyResult content={aiResult} kind={aiResultAction} />
                      )}

                      {aiSources.length > 0 && (
                        <div className="ai-source-list">
                          <strong>Sources consultées</strong>
                          {aiSources.map((source, index) => (
                            <a
                              key={`${source.uri || source.url}-${index}`}
                              href={source.uri || source.url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <ExternalLink size={14} />
                              {source.title || source.uri || source.url}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                </div>
              </>
            )}

            {/* =========================================
                ADMINISTRATION
            ========================================= */}

            {active === "admin" && isAdmin && (
              <>
                <SectionTitle
                  eyebrow="GESTION DE LA PLATEFORME"
                  title="Administration"
                  description="Gère les contenus pédagogiques de DN MED STUDY."
                />

                <div className="stats-grid">
                  <div className="stat-card">
                    <IconTile
                      icon={BookOpen}
                      color="#2563EB"
                      background="#EAF1FF"
                    />

                    <div>
                      <strong>{courses.length}</strong>
                      <span>Cours publiés</span>
                    </div>
                  </div>

                  <div className="stat-card">
                    <IconTile
                      icon={Layers}
                      color="#7C3AED"
                      background="#F1EAFE"
                    />

                    <div>
                      <strong>{subjects.length}</strong>
                      <span>Matières créées</span>
                    </div>
                  </div>

                  <div className="stat-card">
                    <IconTile
                      icon={ClipboardList}
                      color="#0891B2"
                      background="#E4F7FB"
                    />

                    <div>
                      <strong>{exams.length}</strong>
                      <span>Examens publiés</span>
                    </div>
                  </div>
                </div>

                <div className="admin-grid">

                  <button
                    className="admin-card"
                    onClick={() => setModal("subject")}
                  >
                    <IconTile
                      icon={Plus}
                      color="#2563EB"
                      background="#EAF1FF"
                    />

                    <h3>Créer une matière</h3>

                    <p>
                      Ajouter une matière à la bibliothèque.
                    </p>

                    <ChevronRight size={20} />
                  </button>

                  <button
                    className="admin-card"
                    onClick={() => setModal("course")}
                  >
                    <IconTile
                      icon={Upload}
                      color="#059669"
                      background="#E7F8EF"
                    />

                    <h3>Publier un cours</h3>

                    <p>
                      Ajouter un document PDF aux matières.
                    </p>

                    <ChevronRight size={20} />
                  </button>

                  <button
                    className="admin-card"
                    onClick={() => setModal("exam")}
                  >
                    <IconTile
                      icon={FileCheck}
                      color="#7C3AED"
                      background="#F1EAFE"
                    />

                    <h3>Ajouter un examen</h3>

                    <p>
                      Publier un sujet et sa correction.
                    </p>

                    <ChevronRight size={20} />
                  </button>

                  <button
                    className="admin-card"
                    onClick={() => setModal("exam-template")}
                  >
                    <IconTile icon={ClipboardList} color="#0891B2" background="#E4F7FB" />
                    <h3>Modèle d'examen par matière</h3>
                    <p>Enregistrer une seule fois un ancien sujet pour définir uniquement la forme des futurs examens.</p>
                    <ChevronRight size={20} />
                  </button>

                </div>
              </>
            )}

            {/* =========================================
                PARAMÈTRES
            ========================================= */}

            {active === "settings" && (
  <>
    <SectionTitle
      eyebrow="PERSONNALISATION"
      title="Paramètres"
      description="Gère ton compte et tes préférences."
    />

    <div className="settings-card">

      {/* MON COMPTE */}
      <div className="settings-row">
        <IconTile
          icon={UserRound}
          color="#2563EB"
          background="#EAF1FF"
        />

        <div>
          <strong>Mon compte</strong>
          <p>
            {user?.email || "Aucun compte connecté"}
          </p>
        </div>
      </div>

      {/* STATUT DU COMPTE */}
      <div className="settings-row">
        <IconTile
          icon={ShieldCheck}
          color="#059669"
          background="#E7F8EF"
        />

        <div>
          <strong>Statut du compte</strong>
          <p>
            {user
              ? (isAdmin ? "Administrateur" : "Étudiant")
              : "Visiteur"}
          </p>
        </div>
      </div>

      {/* APPARENCE */}
      <div className="settings-row">
        <IconTile
          icon={Eye}
          color="#7C3AED"
          background="#F1EAFE"
        />

        <div>
          <strong>Apparence</strong>
          <p>
            {dark ? "Mode sombre" : "Mode clair"}
          </p>
        </div>

        <button
          className="outline-button"
          onClick={() => setDark(!dark)}
        >
          Changer
        </button>
      </div>

      {/* ACCÈS AU COMPTE */}
      {user ? (
        <div className="settings-row">
          <IconTile
            icon={LogOut}
            color="#DC2626"
            background="#FEECEC"
          />

          <div>
            <strong>Déconnexion</strong>
            <p>Quitter ton espace personnel.</p>
          </div>

          <button
            className="outline-button danger"
            onClick={deconnexion}
          >
            <LogOut size={15} />
            Déconnexion
          </button>
        </div>
      ) : (
        <div className="settings-row">
          <IconTile
            icon={UserRound}
            color="#2563EB"
            background="#EAF1FF"
          />

          <div>
            <strong>Accès au compte</strong>
            <p>Connecte-toi ou crée ton compte étudiant.</p>
          </div>

          <button
            className="primary-button"
            onClick={() => window.location.href = "/connexion"}
          >
            Se connecter / S'inscrire
          </button>
        </div>
      )}

    </div>
  </>
)}

          </div>
        </div>

        {/* NAVIGATION MOBILE */}

        <nav className="mobile-bottom-nav">
          {[
            { id: "home", label: "Accueil", icon: Home },
            { id: "courses", label: "Cours", icon: BookOpen },
            { id: "ai", label: "Assistant", icon: Sparkles },
            { id: "patient", label: "Patient", icon: Stethoscope },
            { id: "anatomie", label: "Anatomie 3D", icon: Activity },
            { id: "exams", label: "Examens", icon: ClipboardList },
            { id: "settings", label: "Compte", icon: UserRound }
          ].map(item => {
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                className={active === item.id ? "active" : ""}
                onClick={() => navigate(item.id)}
              >
                <Icon size={19} />
                {item.label}
              </button>
            );
          })}
        </nav>

      </div>

      {/* =========================================
          MODÈLE PERMANENT D'EXAMEN
      ========================================= */}
      {modal === "exam-template" && (
        <Modal title="Configurer le modèle d'examen" onClose={() => setModal("")}>
          <form className="modal-form" onSubmit={configurerModeleExamen}>
            <p style={{ fontSize: 13, lineHeight: 1.6, color: "#64748B" }}>
              Ajoute un ancien sujet une seule fois pour cette matière. L'IA en extrait uniquement la structure, les types de questions, les consignes, la durée et le barème. Le contenu scientifique de ce sujet ne sera pas réutilisé.
            </p>
            <SelectField
              label="Matière concernée"
              value={templateSubjectId}
              onChange={setTemplateSubjectId}
              options={subjects.map(subject => ({ value: subject.id, label: `${subject.nom} — ${subject.niveau || "Niveau non précisé"}` }))}
            />
            <label className="field">
              <span>Ancien sujet de référence (PDF, 4 Mo maximum)</span>
              <input type="file" accept="application/pdf,.pdf" onChange={e => setTemplateFile(e.target.files?.[0] || null)} required />
            </label>
            {templateFile && <div className="file-selected"><FileCheck size={16} />{templateFile.name}</div>}
            <button className="primary-button full-button" type="submit" disabled={templateBusy}>
              {templateBusy ? "Analyse et enregistrement..." : "Enregistrer le modèle de cette matière"}
            </button>
          </form>
        </Modal>
      )}

      {/* =========================================
          MODALE : CRÉER UNE MATIÈRE
      ========================================= */}

      {modal === "subject" && (
        <Modal
          title="Créer une matière"
          onClose={() => setModal("")}
        >
          <form className="modal-form" onSubmit={ajouterMatiere}>

            <Field
              label="Université"
              value={subjectForm.universite}
              onChange={value =>
                setSubjectForm({ ...subjectForm, universite: value })
              }
              placeholder="Ex : UCAD"
              required
            />

            <Field
              label="Filière"
              value={subjectForm.filiere}
              onChange={value =>
                setSubjectForm({ ...subjectForm, filiere: value })
              }
              placeholder="Ex : Médecine"
              required
            />

            <Field
              label="Niveau"
              value={subjectForm.niveau}
              onChange={value =>
                setSubjectForm({ ...subjectForm, niveau: value })
              }
              placeholder="Ex : Deuxième année"
              required
            />

            <SelectField
              label="Semestre"
              value={subjectForm.semestre}
              onChange={value =>
                setSubjectForm({ ...subjectForm, semestre: value })
              }
              options={semesters}
            />

            <Field
              label="Nom de la matière"
              value={subjectForm.nom}
              onChange={value =>
                setSubjectForm({ ...subjectForm, nom: value })
              }
              placeholder="Ex : Anatomie"
              required
            />

            <button
              className="primary-button full-button"
              type="submit"
              disabled={busy}
            >
              {busy ? "Enregistrement..." : "Créer la matière"}
            </button>

          </form>
        </Modal>
      )}

      {/* =========================================
          MODALE : PUBLIER UN COURS
      ========================================= */}

      {modal === "course" && (
        <Modal
          title="Publier un cours"
          onClose={() => setModal("")}
        >
          <form className="modal-form" onSubmit={ajouterLecon}>

            <Field
  label="Titre du cours"
  value={courseForm.titre}
  onChange={value =>
    setCourseForm({ ...courseForm, titre: value })
  }
  placeholder="Ex : Introduction à l'anatomie"
  required={false}
/>

            <SelectField
              label="Matière"
              value={courseForm.matiereId}
              onChange={value =>
                setCourseForm({ ...courseForm, matiereId: value })
              }
              options={subjects.map(subject => ({
                value: subject.id,
                label: subject.nom
              }))}
            />

            <label className="field">
              <span>Fichier PDF</span>

              <input
                type="file"
                accept=".pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
multiple
onChange={e => {
  setLessonFiles(Array.from(e.target.files || []));
  e.target.value = "";
}}
/>
</label>

{lessonFiles.length > 0 && (
  <div className="file-selected">
    <FileCheck size={16} />
    {lessonFiles.length} PDF sélectionné(s)
  </div>
)}

            <div className="separator-text">
              OU UTILISER UN LIEN PDF
            </div>

            <Field
              label="Lien du PDF"
              value={courseForm.url}
              onChange={value =>
                setCourseForm({ ...courseForm, url: value })
              }
              placeholder="https://..."
            />

            <label className="field">
              <span>Description</span>

              <textarea
                value={courseForm.description}
                onChange={e =>
                  setCourseForm({
                    ...courseForm,
                    description: e.target.value
                  })
                }
                placeholder="Description facultative du cours..."
              />
            </label>

            {uploading && (
              <div className="upload-progress">
                <div className="progress-label">
                  <span>Envoi du cours</span>
                  <strong>{uploadProgress}%</strong>
                </div>

                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <button
              className="primary-button full-button"
              type="submit"
              disabled={busy}
            >
              {busy ? "Publication..." : "Publier le cours"}
            </button>

          </form>
        </Modal>
      )}

      {/* =========================================
          MODALE : AJOUTER UN EXAMEN
      ========================================= */}

      {modal === "exam" && (
        <Modal
          title="Ajouter un examen"
          onClose={() => setModal("")}
        >
          <form className="modal-form" onSubmit={ajouterExamen}>

            <Field
              label="Titre du sujet"
              value={examForm.titre}
              onChange={value =>
                setExamForm({ ...examForm, titre: value })
              }
              placeholder="Ex : Examen d'anatomie"
              required
            />

            <Field
              label="Université"
              value={examForm.universite}
              onChange={value =>
                setExamForm({ ...examForm, universite: value })
              }
              placeholder="Ex : UCAD"
            />

            <Field
              label="Filière"
              value={examForm.filiere}
              onChange={value =>
                setExamForm({ ...examForm, filiere: value })
              }
              placeholder="Ex : Médecine"
            />

            <Field
              label="Niveau"
              value={examForm.niveau}
              onChange={value =>
                setExamForm({ ...examForm, niveau: value })
              }
              placeholder="Ex : Deuxième année"
            />

            <SelectField
              label="Semestre"
              value={examForm.semestre}
              onChange={value =>
                setExamForm({ ...examForm, semestre: value })
              }
              options={semesters}
            />

            <Field
              label="Matière"
              value={examForm.matiere}
              onChange={value =>
                setExamForm({ ...examForm, matiere: value })
              }
              placeholder="Ex : Physiologie"
              required
            />

            <Field
              label="Année"
              value={examForm.annee}
              onChange={value =>
                setExamForm({ ...examForm, annee: value })
              }
              placeholder="Ex : 2025"
            />

            <Field
              label="Lien du sujet"
              value={examForm.url}
              onChange={value =>
                setExamForm({ ...examForm, url: value })
              }
              placeholder="https://..."
              required
            />

            <Field
              label="Lien de correction (facultatif)"
              value={examForm.correctionUrl}
              onChange={value =>
                setExamForm({
                  ...examForm,
                  correctionUrl: value
                })
              }
              placeholder="https://..."
            />

            <button
              className="primary-button full-button"
              type="submit"
              disabled={busy}
            >
              {busy ? "Enregistrement..." : "Publier l'examen"}
            </button>

          </form>
        </Modal>
      )}
      <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');

        * { box-sizing: border-box; }

        .exam-print-target { background:#fff; border:1px solid #E5EAF1; border-radius:20px; padding:26px; box-shadow:0 8px 28px rgba(20,40,70,.06); color:#172B43; }
        .exam-print-heading { padding-bottom:20px; border-bottom:2px solid #E8EEF7; }
        .exam-print-heading h3 { margin:18px 0 8px; font-size:clamp(21px,3vw,27px); line-height:1.3; color:#142A43; letter-spacing:-.5px; }
        .exam-print-heading > p { color:#5D6B7B; line-height:1.65; margin:0 0 15px; }
        .exam-year { font-size:11px; font-weight:800; letter-spacing:1.4px; color:#2563EB; }
        .exam-details { display:flex; flex-wrap:wrap; gap:9px; }
        .exam-details span { background:#F1F5FA; color:#40536B; border-radius:9px; padding:8px 12px; font-size:12px; font-weight:700; }
        .exam-question-section { margin-top:24px; break-inside:avoid-page; }
        .exam-question-section h4 { margin:0 0 5px; padding:11px 14px; background:#EFF5FF; border-left:4px solid #2563EB; border-radius:8px; color:#174A91; font-size:17px; }
        .exam-section-type { color:#718096; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:1px; margin:8px 0; }
        .exam-question { padding:15px 3px; border-bottom:1px solid #E9EEF4; break-inside:avoid; }
        .exam-question-title { display:block; color:#1D2F45; font-size:14px; line-height:1.7; }
        .exam-options { margin:10px 0 0; padding-left:27px; color:#46566A; line-height:1.8; font-size:13px; }
        .exam-correction summary { display:inline-block; cursor:pointer; color:#2563EB; font-size:12px; font-weight:800; padding:6px 10px; border-radius:7px; background:#EFF5FF; }
        .exam-correction p { color:#46566A; font-size:13px; line-height:1.65; margin:8px 0; }
        .exam-coverage { margin-top:20px; padding:12px 14px; background:#F7F9FC; border-radius:9px; color:#526174; font-size:12px; line-height:1.6; }
        .exam-print-footer { margin-top:22px; padding-top:12px; border-top:1px solid #E8EEF4; color:#91A0B1; font-size:10px; text-align:center; }
        @media print {
          @page { size:A4; margin:16mm 14mm; }
          body.printing-single-exam * { visibility:hidden !important; }
          body.printing-single-exam .exam-print-target.is-printing-exam,
          body.printing-single-exam .exam-print-target.is-printing-exam * { visibility:visible !important; }
          body.printing-single-exam .exam-print-target.is-printing-exam { position:absolute !important; left:0 !important; top:0 !important; width:100% !important; max-width:none !important; margin:0 !important; padding:0 !important; border:0 !important; border-radius:0 !important; box-shadow:none !important; background:#fff !important; }
          body.printing-single-exam .exam-print-button,
          body.printing-single-exam .exam-correction summary { display:none !important; }
          body.printing-single-exam .exam-correction { display:block !important; }
          body.printing-single-exam .exam-correction > * { display:block !important; }
          body.printing-single-exam .exam-print-heading h3 { font-size:21pt !important; }
          body.printing-single-exam .exam-question-section h4 { background:#EEF3FA !important; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
          body.printing-single-exam .exam-question { break-inside:avoid; }
          body.printing-single-exam .exam-print-footer { margin-top:18pt; }
        }

        body {
          margin: 0;
          font-family: 'DM Sans', sans-serif;
          background: #F5F7FB;
          color: #172B43;
        }

        button, input, select, textarea { font: inherit; }
        button { cursor: pointer; }
        button:disabled { opacity: .6; cursor: not-allowed; }

        .app-shell {
          min-height: 100vh;
          display: flex;
          background: #F5F7FB;
          color: #172B43;
        }

        .sidebar {
          width: 255px;
          background: #10243A;
          color: white;
          padding: 26px 17px;
          display: flex;
          flex-direction: column;
          flex-shrink: 0;
          min-height: 100vh;
        }

        .brand {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 0 8px 38px;
        }

        .brand-mark {
          width: 43px;
          height: 43px;
          border-radius: 13px;
          display: grid;
          place-items: center;
          color: white;
          background: linear-gradient(135deg, #2563EB, #06B6D4);
          font-size: 19px;
          font-weight: 800;
        }

        .brand strong {
          display: block;
          font-size: 14px;
          letter-spacing: .5px;
        }

        .brand span {
          display: block;
          margin-top: 4px;
          font-size: 11px;
          color: #AAB8C8;
        }

        .sidebar-label {
          padding: 0 11px;
          color: #91A4B8;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 1.3px;
          margin-bottom: 14px;
        }

        .side-navigation { display: grid; gap: 7px; }

        .nav-item {
          display: flex;
          align-items: center;
          gap: 13px;
          width: 100%;
          padding: 13px 12px;
          border: 0;
          border-radius: 10px;
          background: transparent;
          color: #BDCAD8;
          text-align: left;
          font-size: 13px;
          font-weight: 600;
        }

        .nav-item:hover, .nav-item.active {
          color: white;
          background: #243D59;
        }

        .nav-item.active { box-shadow: inset 3px 0 #3B82F6; }

        .sidebar-bottom { margin-top: auto; }

        .sidebar-profile {
          display: flex;
          align-items: center;
          gap: 11px;
          border-top: 1px solid #31475D;
          margin-top: 20px;
          padding: 20px 5px 0;
        }

        .avatar, .topbar-avatar {
          width: 37px;
          height: 37px;
          border-radius: 50%;
          display: grid;
          place-items: center;
          background: #2563EB;
          color: white;
          font-weight: 800;
        }

        .sidebar-profile strong {
          display: block;
          font-size: 12px;
        }

        .sidebar-profile span {
          display: block;
          color: #AAB8C8;
          font-size: 10px;
          margin-top: 4px;
        }

        .main-area { flex: 1; min-width: 0; }

        .topbar {
          height: 75px;
          background: white;
          border-bottom: 1px solid #E8EDF3;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 35px;
        }

        .topbar-title span {
          display: block;
          font-size: 10px;
          color: #8494A7;
          letter-spacing: 1px;
          font-weight: 700;
        }

        .topbar-title strong {
          display: block;
          margin-top: 3px;
          font-size: 16px;
        }

        .topbar-right {
          display: flex;
          align-items: center;
          gap: 16px;
        }

        .page-wrapper {
          max-width: 1450px;
          margin: auto;
          padding: 35px;
        }

        .page-content { display: grid; gap: 27px; }

        .section-title {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 20px;
        }

        .eyebrow {
          color: #2563EB;
          font-size: 10px;
          letter-spacing: 1.5px;
          font-weight: 800;
          margin-bottom: 8px;
        }

        .section-title h1 {
          font-size: 29px;
          margin: 0;
          font-weight: 800;
          letter-spacing: -.7px;
        }

        .section-title p {
          color: #7B8A9B;
          font-size: 13px;
          margin: 8px 0 0;
        }

        .welcome-card {
          min-height: 225px;
          border-radius: 19px;
          background: linear-gradient(110deg, #10243A, #1D4770);
          color: white;
          padding: 34px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          overflow: hidden;
        }

        .welcome-label {
          font-size: 10px;
          letter-spacing: 2px;
          color: #8BC8FF;
          font-weight: 800;
        }

        .welcome-card h2 { font-size: 29px; margin: 13px 0 8px; }

        .welcome-card p {
          max-width: 480px;
          color: #C1D2E4;
          font-size: 13px;
          line-height: 1.7;
        }

        .welcome-card button {
          margin-top: 12px;
          padding: 11px 16px;
          border: 0;
          border-radius: 9px;
          background: white;
          color: #10243A;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          font-weight: 700;
          font-size: 12px;
        }

        .welcome-icon { color: #8BC8FF; opacity: .65; padding: 20px; }

        .stats-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 15px;
        }

        .stat-card {
          min-height: 100px;
          background: white;
          border: 1px solid #E9EEF4;
          border-radius: 14px;
          padding: 18px;
          display: flex;
          align-items: center;
          gap: 13px;
        }

        .stat-card strong { display: block; font-size: 23px; font-weight: 800; }
        .stat-card span { display: block; font-size: 11px; color: #8391A2; margin-top: 5px; }

        .icon-tile {
          width: 45px;
          height: 45px;
          display: grid;
          place-items: center;
          border-radius: 12px;
          flex-shrink: 0;
        }

        .content-section { display: grid; gap: 17px; }

        .section-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
        }

        .section-heading h2 { font-size: 18px; margin: 0; }
        .section-heading p { color: #8391A2; font-size: 12px; margin: 5px 0 0; }

        .tools-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
        }

        .tool-card {
          background: white;
          border: 1px solid #E9EEF4;
          border-radius: 15px;
          text-align: left;
          padding: 21px;
          transition: .2s;
        }

        .tool-card:hover, .subject-card:hover, .admin-card:hover {
          transform: translateY(-3px);
          box-shadow: 0 12px 25px #172B4310;
        }

        .tool-card h3 { font-size: 15px; margin: 17px 0 7px; }

        .tool-card p {
          font-size: 12px;
          color: #8391A2;
          line-height: 1.6;
          min-height: 38px;
        }

        .tool-arrow {
          display: flex;
          align-items: center;
          gap: 6px;
          margin-top: 17px;
          color: #2563EB;
          font-size: 12px;
          font-weight: 700;
        }

        .text-button {
          display: flex;
          align-items: center;
          gap: 5px;
          border: 0;
          background: transparent;
          color: #2563EB;
          font-size: 12px;
          font-weight: 700;
        }

        .history-list, .lesson-list { display: grid; gap: 10px; }

        .history-item, .lesson-card {
          background: white;
          border: 1px solid #E9EEF4;
          border-radius: 12px;
          padding: 13px 16px;
          display: flex;
          align-items: center;
          gap: 13px;
        }

        .history-info, .lesson-info { flex: 1; min-width: 0; }

        .history-info strong, .lesson-info h3 {
          display: block;
          font-size: 13px;
          margin: 0;
        }

        .history-info span, .lesson-info p {
          display: block;
          font-size: 11px;
          color: #8391A2;
          margin: 5px 0 0;
        }

        .history-date { color: #8391A2; font-size: 11px; }

        .filter-panel {
          background: white;
          border: 1px solid #E9EEF4;
          border-radius: 14px;
          padding: 17px;
          display: grid;
          gap: 13px;
        }

        .search-box {
          height: 43px;
          display: flex;
          align-items: center;
          gap: 10px;
          border: 1px solid #E4EAF1;
          border-radius: 9px;
          padding: 0 12px;
          color: #8391A2;
        }

        .search-box input {
          width: 100%;
          border: 0;
          outline: none;
          color: #172B43;
          background: transparent;
          font-size: 12px;
        }

        .filters-row {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 10px;
        }

        .filters-row select, .field input, .field select,
        .field textarea {
          width: 100%;
          min-height: 42px;
          border: 1px solid #E2E8F0;
          border-radius: 9px;
          padding: 10px 12px;
          background: white;
          color: #172B43;
          outline: none;
          font-size: 12px;
        }

        .subjects-grid, .exams-grid, .admin-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 15px;
        }

        .subject-card, .exam-card, .admin-card {
          position: relative;
          background: white;
          border: 1px solid #E9EEF4;
          border-radius: 14px;
          padding: 19px;
          transition: .2s;
        }

        /* Cartes illustrées : années et semestres */
        .year-card, .semester-card {
          isolation: isolate;
          overflow: hidden;
          min-height: 190px;
          border: 0;
          border-radius: 20px;
          padding: 22px;
          color: #FFFFFF;
          text-align: left;
          box-shadow: 0 12px 28px rgba(15, 40, 65, .16);
          cursor: pointer;
        }

        .year-card {
          background: linear-gradient(145deg, #075B49 0%, #087B60 52%, #123E43 100%);
        }

        .semester-card {
          background: linear-gradient(145deg, #174C83 0%, #087F8C 55%, #173B58 100%);
        }

        .year-card:nth-child(2) { background: linear-gradient(145deg,#5B3B85,#8A4E83 55%,#382C58); }
        .year-card:nth-child(3) { background: linear-gradient(145deg,#8A5420,#B47A25 55%,#51391F); }
        .year-card:nth-child(4) { background: linear-gradient(145deg,#145D70,#168D9B 55%,#173F5B); }
        .year-card:nth-child(5) { background: linear-gradient(145deg,#783C53,#A94E65 55%,#492C4B); }
        .year-card:nth-child(6) { background: linear-gradient(145deg,#365C39,#648B42 55%,#263F39); }

        .semester-card:nth-child(2) {
          background: linear-gradient(145deg,#70417D,#A44E83 55%,#452E60);
        }

        .year-card::before, .semester-card::before {
          content: "";
          position: absolute;
          z-index: -1;
          width: 170px;
          height: 170px;
          right: -38px;
          top: 22px;
          border: 1px solid rgba(255,255,255,.25);
          border-radius: 50%;
          box-shadow: 0 0 0 17px rgba(255,255,255,.045),
                      0 0 0 36px rgba(255,255,255,.035);
        }

        .year-card::after, .semester-card::after {
          content: "✦";
          position: absolute;
          right: 24px;
          top: 23px;
          color: rgba(255,255,255,.75);
          font-size: 25px;
        }

        .year-card .icon-tile, .semester-card .icon-tile {
          border: 1px solid rgba(255,255,255,.22);
          border-radius: 14px;
          backdrop-filter: blur(8px);
        }

        .year-card h3, .semester-card h3 {
          position: relative;
          z-index: 1;
          margin: 25px 0 7px;
          color: #FFFFFF;
          font-size: 19px;
          font-weight: 800;
          text-shadow: 0 2px 8px rgba(0,0,0,.16);
        }

        .year-card p, .semester-card p {
          position: relative;
          z-index: 1;
          margin: 0;
          color: rgba(255,255,255,.82);
          font-size: 12px;
          font-weight: 600;
        }

        .year-card:hover, .semester-card:hover {
          transform: translateY(-5px);
          box-shadow: 0 18px 34px rgba(15,40,65,.23);
        }

        /* Matières et cours */
        .subject-card {
          border-radius: 18px;
          box-shadow: 0 7px 20px rgba(23,43,67,.055);
        }

        .lesson-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
        }

        .lesson-grid .lesson-card {
          position: relative;
          min-width: 0;
          min-height: 190px;
          padding: 19px;
          border: 1px solid #E5ECF3;
          border-radius: 17px;
          background: linear-gradient(145deg,#FFFFFF,#F5F9FC);
          box-shadow: 0 7px 20px rgba(23,43,67,.06);
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 12px;
          transition: transform .2s ease, box-shadow .2s ease;
        }

        .lesson-grid .lesson-card:hover {
          transform: translateY(-3px);
          box-shadow: 0 13px 26px rgba(23,43,67,.11);
        }

        .lesson-grid .lesson-info {
          width: 100%;
          flex: 1;
        }

        .lesson-grid .lesson-info h3 {
          font-size: 14px;
          line-height: 1.45;
          color: #17365D;
        }

        .lesson-grid .lesson-info p {
          font-size: 11px;
          line-height: 1.5;
          overflow-wrap: anywhere;
        }

        .lesson-grid .lesson-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          width: 100%;
        }

        .lesson-grid .lesson-actions button {
          flex: 1;
          min-width: 0;
        }

        .subject-main {
          display: block;
          width: 100%;
          border: 0;
          background: transparent;
          text-align: left;
          padding: 0;
          color: inherit;
        }

        .subject-main h3, .exam-card h3, .admin-card h3 {
          font-size: 15px;
          margin: 14px 0 6px;
        }

        .subject-main p, .exam-card p, .admin-card p {
          font-size: 11px;
          color: #8391A2;
          margin: 0 0 10px;
        }

        .subject-main > span {
          font-size: 10px;
          color: #2563EB;
          font-weight: 700;
        }

        .subject-footer {
          border-top: 1px solid #EDF1F5;
          padding-top: 12px;
          margin-top: 14px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          color: #2563EB;
          font-size: 11px;
          font-weight: 700;
        }

        .delete-subject, .delete-exam {
          border: 0;
          background: #FEECEC;
          color: #DC2626;
          border-radius: 8px;
          padding: 8px;
        }

        .delete-subject { position: absolute; top: 17px; right: 17px; }

        .primary-button, .outline-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          border-radius: 9px;
          padding: 11px 14px;
          font-size: 12px;
          font-weight: 700;
          text-decoration: none;
          white-space: nowrap;
        }

        .primary-button {
          border: 1px solid #2563EB;
          background: #2563EB;
          color: white;
        }

        .primary-button:hover { background: #1D4ED8; }

        .outline-button {
          border: 1px solid #DCE5EF;
          background: white;
          color: #2563EB;
        }

        .outline-button:hover { background: #EFF6FF; }

        .icon-button {
          width: 37px;
          height: 37px;
          display: inline-grid;
          place-items: center;
          border: 1px solid #E7EDF4;
          border-radius: 9px;
          background: white;
          color: #526579;
        }

        .danger { color: #DC2626; }

        .exam-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .exam-year { font-size: 10px; color: #8391A2; }

        .exam-details { display: flex; gap: 7px; margin: 14px 0; }

        .exam-details span {
          padding: 6px 9px;
          background: #F1F5F9;
          border-radius: 6px;
          font-size: 10px;
          color: #526579;
        }

        .exam-actions { display: grid; gap: 9px; }

        .no-correction {
          font-size: 11px;
          color: #8391A2;
          text-align: center;
        }

        .delete-exam {
          margin-top: 13px;
          display: inline-flex;
          align-items: center;
          gap: 7px;
        }

        .back-button {
          border: 0;
          background: transparent;
          color: #2563EB;
          display: flex;
          align-items: center;
          gap: 7px;
          font-size: 12px;
          font-weight: 700;
        }

        .empty-state {
          background: white;
          border: 1px dashed #DCE5EF;
          border-radius: 14px;
          padding: 45px 20px;
          text-align: center;
        }

        .empty-icon { color: #94A3B8; margin-bottom: 12px; }
        .empty-state h3 { margin: 0; font-size: 15px; }
        .empty-state p { font-size: 12px; color: #8391A2; }

        .ai-container, .settings-card {
          background: white;
          border: 1px solid #E9EEF4;
          border-radius: 16px;
          padding: 25px;
        }

        .ai-intro {
          display: flex;
          gap: 15px;
          align-items: center;
          margin-bottom: 23px;
        }

        .ai-logo {
          width: 55px;
          height: 55px;
          display: grid;
          place-items: center;
          background: #EAF1FF;
          color: #2563EB;
          border-radius: 15px;
        }

        .ai-intro h2 { font-size: 17px; margin: 0 0 6px; }
        .ai-intro p { color: #8391A2; font-size: 12px; margin: 0; }

        .upload-area {
          min-height: 150px;
          border: 2px dashed #CBD8E7;
          border-radius: 13px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 9px;
          color: #2563EB;
          background: #F8FAFC;
          cursor: pointer;
        }

        .upload-area strong { font-size: 13px; color: #172B43; }
        .upload-area span { font-size: 11px; color: #8391A2; }

        .ai-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 9px;
          margin: 18px 0;
        }

        .ai-action {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 10px 13px;
          border: 1px solid #E2E8F0;
          border-radius: 9px;
          background: white;
          color: #526579;
          font-size: 11px;
          font-weight: 700;
        }

        .ai-action.selected {
          background: #EFF6FF;
          color: #2563EB;
          border-color: #93C5FD;
        }

        .field { display: grid; gap: 7px; margin-bottom: 15px; }

        .field > span {
          color: #526579;
          font-size: 11px;
          font-weight: 700;
        }

        .field textarea { resize: vertical; min-height: 90px; }

        .ai-submit { width: 100%; min-height: 46px; }

        .ai-result {
          margin-top: 25px;
          border-top: 1px solid #E9EEF4;
          padding-top: 23px;
        }

        .result-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
        }

        .result-header h2 { font-size: 18px; margin: 0; }


        .study-result { box-sizing:border-box; width:100%; min-width:0; max-width:100%; margin-top:15px; padding:22px; border:1px solid #E2E8F0; border-radius:15px; background:#F8FAFC; color:#334155; font-size:14px; line-height:1.8; overflow-wrap:anywhere; word-break:normal; }
        .study-result * { max-width:100%; box-sizing:border-box; }
        .study-result p,.study-result li,.study-result h2,.study-result h3 { overflow-wrap:anywhere; word-break:normal; }
        .study-table-wrap { width:100%; max-width:100%; min-width:0; margin:12px 0 18px; overflow:hidden; border:1px solid #DCE5F0; border-radius:10px; }
        .study-table { width:100%; min-width:0; table-layout:fixed; border-collapse:collapse; font-size:12px; line-height:1.45; }
        .study-table th,.study-table td { padding:10px 12px; border-bottom:1px solid #E2E8F0; border-right:1px solid #E2E8F0; text-align:left; vertical-align:top; overflow-wrap:anywhere; word-break:normal; }
        .study-table th { background:#EAF1FF; color:#1D4ED8; font-weight:800; }
        .study-table tr:last-child td { border-bottom:0; }
        .study-result-label { display:inline-block; margin-bottom:15px; padding:5px 9px; border-radius:7px; background:#E8F1FF; color:#2563EB; font-size:9px; font-weight:900; letter-spacing:1px; }
        .study-result h2 { margin:18px 0 10px; color:#17345A; font-size:20px; line-height:1.35; }
        .study-result h3 { margin:17px 0 8px; color:#2563EB; font-size:16px; line-height:1.4; }
        .study-result p { margin:0 0 12px; }
        .study-result ul,.study-result ol { margin:7px 0 15px; padding-left:23px; }
        .study-result li { margin:5px 0; padding-left:3px; }
        .study-result strong { color:#172B43; font-weight:800; }
        .study-result code { padding:2px 5px; border-radius:5px; background:#E2E8F0; }
        .study-flashcards { border-top:3px solid #8B5CF6; }
        .study-resume { border-top:3px solid #2563EB; }
        .study-chat { border-top:3px solid #06B6D4; }
        .dark-mode .lesson-grid .lesson-card {
          background: linear-gradient(145deg,#192A3C,#1B3045);
          border-color: #334B63;
        }
        .dark-mode .lesson-grid .lesson-info h3 { color: #E5EEF8; }
        .dark-mode .study-result { background:#172538; border-color:#334155; color:#D5DFEA; }
        .dark-mode .study-result h2,.dark-mode .study-result strong { color:#F1F5F9; }
        .dark-mode .study-result h3 { color:#7CB7FF; }
        .dark-mode .study-result-label { background:#243D5C; color:#93C5FD; }
        .dark-mode .study-result code { background:#334155; }
        .dark-mode .study-table-wrap { border-color:#334155; }
        .dark-mode .study-table th { background:#243D5C; color:#BFDBFE; }
        .dark-mode .study-table td,.dark-mode .study-table th { border-color:#334155; }
        @media(max-width:600px) { .study-result { width:100%; max-width:100%; min-width:0; padding:16px; font-size:13px; } .study-result h2 { font-size:18px; } .study-result h3 { font-size:15px; } .study-table { font-size:11px; } .study-table th,.study-table td { padding:8px; } }

        .result-content {
          white-space: pre-wrap;
          line-height: 1.8;
          font-size: 13px;
          color: #334155;
          background: #F8FAFC;
          padding: 20px;
          border-radius: 11px;
          margin-top: 15px;
          overflow-wrap: anywhere;
        }


        .qcm-experience { display: grid; gap: 18px; margin-top: 16px; }
        .qcm-summary {
          display: flex; justify-content: space-between; align-items: center; gap: 18px;
          padding: 22px; border: 1px solid #DCE8F8; border-radius: 17px;
          background: linear-gradient(135deg, #F2F7FF 0%, #FFFFFF 70%);
        }
        .qcm-kicker { color: #2563EB; font-size: 10px; font-weight: 900; letter-spacing: 1.2px; }
        .qcm-summary h3 { margin: 7px 0 5px; color: #172B43; font-size: 19px; }
        .qcm-summary p { margin: 0; color: #718096; font-size: 12px; }
        .qcm-score {
          min-width: 94px; padding: 12px; border-radius: 14px; text-align: center;
          background: #FFFFFF; border: 1px solid #DCE8F8;
        }
        .qcm-score strong { display: block; color: #2563EB; font-size: 27px; line-height: 1.1; }
        .qcm-score small { color: #8291A5; font-size: 15px; }
        .qcm-score span { display: block; margin-top: 5px; color: #718096; font-size: 9px; font-weight: 700; }
        .qcm-progress { padding: 0 3px; }
        .qcm-progress-label { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 8px; color: #64748B; font-size: 11px; }
        .qcm-progress-label strong { color: #2563EB; }
        .qcm-progress-track { height: 7px; border-radius: 20px; overflow: hidden; background: #E8EEF6; }
        .qcm-progress-fill { height: 100%; border-radius: inherit; background: linear-gradient(90deg, #2563EB, #06B6D4); transition: width .25s ease; }
        .qcm-card {
          padding: 20px; border: 1px solid #E4EAF2; border-radius: 16px;
          background: #FFFFFF; box-shadow: 0 5px 18px #19365A08;
        }
        .qcm-card-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 14px; }
        .qcm-number { color: #2563EB; font-size: 10px; font-weight: 900; letter-spacing: 1px; }
        .qcm-type { padding: 6px 9px; border-radius: 20px; color: #53657B; background: #F1F5F9; font-size: 9px; font-weight: 800; }
        .qcm-type.multiple { color: #7C3AED; background: #F3EFFF; }
        .qcm-question { margin: 0 0 17px; color: #172B43; font-size: 15px; line-height: 1.65; }
        .qcm-options { display: grid; gap: 9px; }
        .qcm-option {
          display: flex; align-items: center; gap: 12px; width: 100%; min-height: 52px;
          padding: 10px 13px; border: 1px solid #E1E8F0; border-radius: 12px;
          background: #FFFFFF; color: #334155; text-align: left; cursor: pointer;
          transition: border-color .15s ease, background .15s ease, transform .15s ease;
        }
        .qcm-option:not(:disabled):hover { border-color: #93B8F8; background: #F7FAFF; transform: translateY(-1px); }
        .qcm-letter {
          display: grid; place-items: center; flex: 0 0 29px; height: 29px;
          border-radius: 9px; background: #EFF4FB; color: #526579; font-size: 11px; font-weight: 900;
        }
        .qcm-option-text { flex: 1; font-size: 12px; line-height: 1.5; }
        .qcm-option.chosen { border-color: #5B91ED; background: #EFF6FF; }
        .qcm-option.chosen .qcm-letter { color: #FFFFFF; background: #2563EB; }
        .qcm-option.option-correct { border-color: #6AC69A; background: #ECFDF3; color: #166534; }
        .qcm-option.option-correct .qcm-letter { color: #FFFFFF; background: #16A34A; }
        .qcm-option.option-wrong { border-color: #F0A1A1; background: #FFF1F2; color: #9F1239; }
        .qcm-option.option-wrong .qcm-letter { color: #FFFFFF; background: #E11D48; }
        .qcm-option-icon { flex: 0 0 auto; }
        .qcm-correct-button {
          display: inline-flex; align-items: center; justify-content: center; gap: 8px;
          margin-top: 15px; padding: 11px 15px; border: 0; border-radius: 10px;
          background: #2563EB; color: #FFFFFF; font-size: 11px; font-weight: 800; cursor: pointer;
        }
        .qcm-correct-button:disabled { opacity: .4; cursor: not-allowed; }
        .qcm-explanation { margin-top: 15px; padding: 14px; border-radius: 12px; font-size: 12px; line-height: 1.65; }
        .qcm-explanation.success { color: #166534; background: #F0FDF4; border: 1px solid #BBF7D0; }
        .qcm-explanation.error { color: #9F1239; background: #FFF1F2; border: 1px solid #FECDD3; }
        .qcm-explanation-title { display: flex; align-items: center; gap: 8px; margin-bottom: 7px; }
        .qcm-explanation p { margin: 5px 0 0; }
        .qcm-final-result {
          display: flex; align-items: center; gap: 13px; padding: 17px;
          border: 1px solid #C7E6D5; border-radius: 14px; background: #F0FDF4;
        }
        .qcm-final-icon { display: grid; place-items: center; width: 43px; height: 43px; flex: 0 0 43px; border-radius: 12px; color: #15803D; background: #DCFCE7; }
        .qcm-final-result > div:nth-child(2) { flex: 1; }
        .qcm-final-result strong { color: #166534; font-size: 13px; }
        .qcm-final-result p { margin: 4px 0 0; color: #4B6B58; font-size: 11px; }
        .ai-source-list { display: grid; gap: 9px; margin-top: 16px; padding: 15px; border: 1px solid #DCE8F8; border-radius: 12px; background: #F8FBFF; }
        .ai-source-list > strong { color: #334155; font-size: 11px; }
        .ai-source-list a { display: flex; align-items: center; gap: 8px; color: #2563EB; font-size: 11px; overflow-wrap: anywhere; text-decoration: none; }
        .ai-source-list a:hover { text-decoration: underline; }

        .admin-card { text-align: left; color: inherit; cursor: pointer; }

        .admin-card > svg {
          position: absolute;
          right: 18px;
          bottom: 20px;
          color: #2563EB;
        }

        .settings-card { display: grid; }

        .settings-row {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 17px 0;
          border-bottom: 1px solid #EDF1F5;
        }

        .settings-row:last-child { border-bottom: 0; }
        .settings-row > div:nth-child(2) { flex: 1; }
        .settings-row strong { font-size: 13px; }
        .settings-row p { font-size: 11px; color: #8391A2; margin: 5px 0 0; }

        .upload-progress { margin: 12px 0 18px; }

        .progress-label {
          display: flex;
          justify-content: space-between;
          font-size: 12px;
          color: #526579;
          margin-bottom: 8px;
        }

        .progress-track {
          width: 100%;
          height: 9px;
          background: #E5EAF1;
          border-radius: 20px;
          overflow: hidden;
        }

        .progress-fill {
          height: 100%;
          background: linear-gradient(90deg, #2563EB, #06B6D4);
          border-radius: 20px;
          transition: width .2s ease;
        }

        .modal-overlay {
          position: fixed;
          inset: 0;
          z-index: 100;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 18px;
          background: #0F172A99;
          overflow-y: auto;
        }

        .modal-card {
          width: 100%;
          max-width: 520px;
          max-height: 90vh;
          overflow-y: auto;
          background: white;
          border-radius: 16px;
          padding: 23px;
          box-shadow: 0 25px 80px #0003;
        }

        .modal-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 22px;
        }

        .modal-header h2 { font-size: 18px; margin: 0; }
        .modal-form { display: grid; gap: 2px; }
        .full-button { width: 100%; margin-top: 9px; }

        .file-selected {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 11px;
          color: #059669;
          overflow-wrap: anywhere;
        }

        .separator-text {
          text-align: center;
          font-size: 10px;
          font-weight: 800;
          color: #94A3B8;
          margin: 5px 0 13px;
        }

        .loading-screen {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 15px;
          background: #F5F7FB;
        }

        .loading-screen p { color: #8391A2; font-size: 12px; }

        .spin { animation: spin 1s linear infinite; }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        .mobile-menu-button, .mobile-dropdown, .mobile-bottom-nav {
          display: none;
        }

        .dark-mode {
          background: #101D2C;
          color: #E5EDF7;
        }

        .dark-mode .main-area,
        .dark-mode .page-wrapper { background: #101D2C; }

        .dark-mode .topbar,
        .dark-mode .stat-card,
        .dark-mode .tool-card,
        .dark-mode .subject-card,
        .dark-mode .exam-card,
        .dark-mode .admin-card,
        .dark-mode .history-item,
        .dark-mode .lesson-card,
        .dark-mode .filter-panel,
        .dark-mode .ai-container,
        .dark-mode .settings-card,
        .dark-mode .empty-state {
          background: #192A3C;
          border-color: #2C4055;
          color: #E5EDF7;
        }

        .dark-mode .section-title p,
        .dark-mode .section-heading p,
        .dark-mode .tool-card p,
        .dark-mode .subject-main p,
        .dark-mode .exam-card p,
        .dark-mode .admin-card p,
        .dark-mode .history-info span,
        .dark-mode .lesson-info p {
          color: #A9B8C8;
        }

        .dark-mode .search-box,
        .dark-mode .filters-row select,
        .dark-mode .field input,
        .dark-mode .field select,
        .dark-mode .field textarea,
        .dark-mode .outline-button,
        .dark-mode .icon-button {
          background: #192A3C;
          color: #E5EDF7;
          border-color: #354A60;
        }

        .dark-mode .search-box input { color: white; }

        .dark-mode .result-content {
          background: #10243A;
          color: #E5EDF7;
        }

        .dark-mode .qcm-summary,
        .dark-mode .qcm-card,
        .dark-mode .qcm-score,
        .dark-mode .ai-source-list {
          background: #192A3C;
          border-color: #354A60;
        }
        .dark-mode .qcm-summary h3,
        .dark-mode .qcm-question,
        .dark-mode .ai-source-list > strong { color: #E5EDF7; }
        .dark-mode .qcm-summary p,
        .dark-mode .qcm-progress-label,
        .dark-mode .qcm-type { color: #A9B8C8; }
        .dark-mode .qcm-option { background: #142438; border-color: #354A60; color: #E5EDF7; }
        .dark-mode .qcm-option.chosen { background: #1E3A5F; border-color: #60A5FA; }
        .dark-mode .qcm-option.option-correct { background: #123B2B; border-color: #23875A; color: #BBF7D0; }
        .dark-mode .qcm-option.option-wrong { background: #451D2A; border-color: #9F3A54; color: #FECDD3; }
        .dark-mode .qcm-letter { background: #263B52; color: #D7E3F0; }
        .dark-mode .qcm-explanation.success { background: #123B2B; border-color: #23875A; color: #BBF7D0; }
        .dark-mode .qcm-explanation.error { background: #451D2A; border-color: #9F3A54; color: #FECDD3; }
        .dark-mode .qcm-final-result { background: #123B2B; border-color: #23875A; }
        .dark-mode .qcm-final-result strong { color: #BBF7D0; }
        .dark-mode .qcm-final-result p { color: #A7D8BA; }
        .dark-mode .qcm-final-icon { background: #1D5A3C; color: #BBF7D0; }


        @media (max-width: 1050px) {
          .stats-grid { grid-template-columns: repeat(2, 1fr); }

          .subjects-grid, .exams-grid, .admin-grid {
            grid-template-columns: repeat(2, 1fr);
          }

          .page-wrapper { padding: 25px; }
        }

        @media (max-width: 700px) {
          .sidebar { display: none; }

          .topbar {
            height: 65px;
            padding: 0 15px;
          }

          .mobile-menu-button {
            display: grid;
            place-items: center;
            width: 38px;
            height: 38px;
            border: 0;
            border-radius: 9px;
            background: #EFF6FF;
            color: #2563EB;
          }

          .topbar-title { flex: 1; margin-left: 12px; }
          .topbar-title span { font-size: 9px; }
          .topbar-title strong { font-size: 13px; }
          .topbar-right { gap: 8px; }

          .topbar-avatar {
            width: 32px;
            height: 32px;
          }

          .page-wrapper { padding: 22px 15px 100px; }

          .section-title {
            align-items: flex-start;
            flex-direction: column;
          }

          .section-title h1 { font-size: 24px; }

          .welcome-card {
            padding: 23px;
            min-height: 190px;
          }

          .welcome-card h2 { font-size: 23px; }
          .welcome-icon { display: none; }

          .stats-grid { gap: 10px; }

          .stat-card {
            padding: 13px;
            min-height: 83px;
            gap: 9px;
          }

          .stat-card .icon-tile {
            width: 37px;
            height: 37px;
          }

          .stat-card strong { font-size: 19px; }
          .stat-card span { font-size: 10px; }

          .tools-grid, .exams-grid, .admin-grid {
            grid-template-columns: 1fr;
          }

          .subjects-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 11px;
          }

          .year-card, .semester-card {
            min-height: 165px;
            padding: 15px;
            border-radius: 16px;
          }

          .year-card h3, .semester-card h3 {
            font-size: 15px;
            margin-top: 20px;
          }

          .year-card p, .semester-card p {
            font-size: 10px;
          }

          .lesson-grid {
            grid-template-columns: 1fr;
          }

          .filters-row { grid-template-columns: 1fr; }

          .history-item, .lesson-card { flex-wrap: wrap; }
          .history-date { margin-left: auto; }
          .lesson-info { min-width: 55%; }

          .ai-container { padding: 17px; }
          .qcm-summary { align-items: flex-start; padding: 16px; }
          .qcm-score { min-width: 72px; padding: 10px 7px; }
          .qcm-score strong { font-size: 22px; }
          .qcm-card { padding: 15px; }
          .qcm-card-top { align-items: flex-start; flex-direction: column; }
          .qcm-final-result { align-items: flex-start; flex-wrap: wrap; }
          .qcm-final-result .outline-button { width: 100%; justify-content: center; }


          .ai-actions {
            display: grid;
            grid-template-columns: 1fr;
          }

          .mobile-dropdown {
            display: grid;
            position: absolute;
            z-index: 50;
            top: 60px;
            left: 12px;
            width: min(260px, calc(100vw - 24px));
            background: white;
            border: 1px solid #E5EAF0;
            border-radius: 12px;
            padding: 8px;
            box-shadow: 0 15px 35px #0002;
          }

          .mobile-dropdown button {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 12px;
            border: 0;
            border-radius: 8px;
            background: transparent;
            color: #172B43;
            text-align: left;
            font-size: 12px;
          }

          .mobile-dropdown button:hover {
            background: #EFF6FF;
            color: #2563EB;
          }

          .mobile-bottom-nav {
            position: fixed;
            z-index: 40;
            bottom: 0;
            left: 0;
            right: 0;
            height: 67px;
            display: flex;
            justify-content: space-around;
            align-items: center;
            background: white;
            border-top: 1px solid #E8EDF3;
            padding-bottom: env(safe-area-inset-bottom);
          }

          .mobile-bottom-nav button {
            border: 0;
            background: transparent;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 4px;
            color: #8391A2;
            font-size: 9px;
          }

          .mobile-bottom-nav button.active {
            color: #2563EB;
            font-weight: 800;
          }

          .dark-mode .mobile-bottom-nav,
          .dark-mode .mobile-dropdown {
            background: #192A3C;
            border-color: #354A60;
          }

          .dark-mode .mobile-dropdown button { color: #E5EDF7; }

          .modal-card { padding: 18px; }
        }

        input, textarea, select {
          font-size: 16px;
          max-width: 100%;
        }

        .field input:focus,
        .field textarea:focus,
        .field select:focus,
        .search-box:focus-within {
          border-color: #60A5FA;
          box-shadow: 0 0 0 3px #2563EB18;
        }

        .modal-card {
          overscroll-behavior: contain;
          -webkit-overflow-scrolling: touch;
        }

        .field input, .field textarea {
          scroll-margin-bottom: 120px;
        }
        /* Identités visuelles distinctes : années, semestres et matières */
        .year-card {
          min-height: 205px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          justify-content: flex-end;
          position: relative;
          isolation: isolate;
          padding: 20px;
          border-radius: 23px;
          overflow: hidden;
          border: 0;
          text-align: left;
          color: #fff;
          background: linear-gradient(145deg,#075B49,#0B8067 58%,#123F48);
          box-shadow: 0 13px 28px rgba(16,54,68,.15);
        }
        .year-card-2 { background: linear-gradient(145deg,#49306E,#87508D 58%,#392A55); }
        .year-card-3 { background: linear-gradient(145deg,#754516,#B57A28 58%,#57391F); }
        .year-card-4 { background: linear-gradient(145deg,#104D65,#1595A1 58%,#173F59); }
        .year-card-5 { background: linear-gradient(145deg,#71394F,#B24F70 58%,#4B2E51); }
        .year-card-6 { background: linear-gradient(145deg,#31583B,#729C48 58%,#29443A); }
        .year-card::before { content:""; position:absolute; z-index:-1; width:210px; height:210px; right:-85px; top:-78px; border:1px solid rgba(255,255,255,.24); border-radius:50%; box-shadow:0 0 0 20px rgba(255,255,255,.045),0 0 0 42px rgba(255,255,255,.035); }
        .year-watermark { position:absolute; right:15px; top:5px; font-size:92px; line-height:1; font-weight:900; letter-spacing:-7px; color:rgba(255,255,255,.13); }
        .year-symbol { width:57px; height:57px; display:grid; place-items:center; border-radius:17px; color:#fff; background:rgba(255,255,255,.17); border:1px solid rgba(255,255,255,.24); backdrop-filter:blur(8px); margin-bottom:auto; }
        .year-kicker,.semester-kicker { margin-top:23px; font-size:9px; font-weight:800; letter-spacing:1.7px; color:rgba(255,255,255,.72); }
        .year-card h3 { margin:7px 0 10px; color:#fff; font-size:18px; font-weight:800; }
        .year-meta,.semester-meta { display:flex; width:100%; justify-content:space-between; align-items:center; color:rgba(255,255,255,.88); font-size:12px; font-weight:700; }
        .year-meta span,.semester-meta span { font-size:20px; }
        .year-card:hover { transform:translateY(-4px); box-shadow:0 18px 32px rgba(16,54,68,.23); }

        .semester-card { min-height:185px; position:relative; display:flex; flex-direction:column; align-items:flex-start; justify-content:flex-end; overflow:hidden; isolation:isolate; padding:20px; border:0; border-radius:20px; text-align:left; color:#fff; background:linear-gradient(135deg,#164C78,#247FA0); }
        .semester-card-2 { background:linear-gradient(135deg,#594078,#A04D80); }
        .semester-orbit { position:absolute; z-index:-1; width:150px; height:150px; right:-30px; top:-40px; border:1px solid rgba(255,255,255,.25); border-radius:50%; box-shadow:0 0 0 14px rgba(255,255,255,.05),0 0 0 30px rgba(255,255,255,.035); }
        .semester-symbol { position:absolute; right:18px; top:18px; width:48px; height:48px; display:grid; place-items:center; border-radius:15px; color:#fff; background:rgba(255,255,255,.16); }
        .semester-number { position:absolute; right:17px; bottom:42px; font-size:76px; line-height:1; color:rgba(255,255,255,.13); }
        .semester-card h3 { margin:5px 0 12px; color:#fff; font-size:19px; font-weight:800; }
        .semester-meta { font-size:11px; }
        .semester-card:hover { transform:translateY(-4px); }

        .specialty-card { min-width:0; padding:0; overflow:hidden; border:1px solid #E5ECF3; border-radius:20px; background:#fff; box-shadow:0 8px 22px rgba(23,43,67,.065); transition:transform .2s ease,box-shadow .2s ease; }
        .specialty-card:hover { transform:translateY(-4px); box-shadow:0 15px 30px rgba(23,43,67,.12); }
        .specialty-main { position:relative; display:flex; flex-direction:column; align-items:flex-start; min-height:185px; padding:15px !important; overflow:hidden; }
        .specialty-art { position:relative; display:grid; place-items:center; width:100%; height:90px; margin-bottom:11px; overflow:hidden; border-radius:15px; background:linear-gradient(135deg,#EAF2FF,#F5F7FC); }
        .specialty-emoji { position:relative; z-index:1; font-size:43px; line-height:1; filter:drop-shadow(0 5px 5px rgba(20,50,80,.13)); }
        .specialty-orbit { position:absolute; width:100px; height:100px; border:1px solid rgba(49,87,135,.12); border-radius:50%; box-shadow:0 0 0 12px rgba(49,87,135,.035); }
        .specialty-label { font-size:9px; font-weight:800; letter-spacing:1px; text-transform:uppercase; color:#71839A; }
        .specialty-main h3 { margin:5px 0 5px !important; font-size:14px !important; line-height:1.3; color:#1D344E; font-weight:800; }
        .specialty-main p { margin:0 0 7px !important; font-size:10px !important; color:#8492A3; }
        .specialty-main .specialty-semester { display:inline-flex; padding:5px 8px; border-radius:8px; background:#F1F5FA; color:#52677F; font-size:9px; font-weight:700; }
        .specialty-footer { margin:0; padding:10px 14px; border-top:1px solid #EEF2F6; color:#60748B; font-size:10px; }
        .specialty-arrow { display:grid; place-items:center; width:26px; height:26px; border-radius:9px; color:#2563EB; background:#EEF4FF; }
        .specialty-card[data-theme="cardio"] .specialty-art,.specialty-card[data-theme="hemato"] .specialty-art { background:linear-gradient(135deg,#FFF0F1,#FFE1E6); }
        .specialty-card[data-theme="neuro"] .specialty-art { background:linear-gradient(135deg,#F1EDFF,#E4DEFF); }
        .specialty-card[data-theme="parasito"] .specialty-art,.specialty-card[data-theme="microbio"] .specialty-art { background:linear-gradient(135deg,#E8F8EF,#D9F1E3); }
        .specialty-card[data-theme="pharmaco"] .specialty-art { background:linear-gradient(135deg,#EAF3FF,#DDEBFF); }
        .specialty-card[data-theme="respiratoire"] .specialty-art,.specialty-card[data-theme="physio"] .specialty-art { background:linear-gradient(135deg,#E4F7FA,#D4EFF4); }
        .specialty-card[data-theme="biochimie"] .specialty-art,.specialty-card[data-theme="genetique"] .specialty-art { background:linear-gradient(135deg,#FFF6E6,#FCE9C8); }
        .specialty-card[data-theme="odontologie"] .specialty-art { background:linear-gradient(135deg,#EAF7FF,#D9EEFA); }
        .dark-mode .specialty-card { background:#172536; border-color:#2C4055; }
        .dark-mode .specialty-main h3 { color:#F1F5F9; }
        .dark-mode .specialty-main p { color:#A5B4C5; }
        .dark-mode .specialty-main .specialty-semester { background:#24384D; color:#C7D5E4; }
        .dark-mode .specialty-footer { border-color:#2C4055; color:#B6C5D5; }
        @media (max-width:600px) {
          .year-card { min-height:190px; padding:15px; }
          .year-card h3 { font-size:15px; }
          .semester-card { min-height:170px; padding:15px; }
          .specialty-main { min-height:174px; padding:11px !important; }
          .specialty-art { height:76px; }
          .specialty-emoji { font-size:36px; }
          .specialty-main h3 { font-size:12px !important; }
          .specialty-main p { font-size:9px !important; }
        }

        /* Cartes immersives : l’illustration occupe toute la surface */
        .specialty-card {
          position:relative;
          min-height:270px;
          border:0;
          border-radius:22px;
          overflow:hidden;
          background:linear-gradient(145deg,#DCEBFA,#AFC8E5);
          box-shadow:0 12px 28px rgba(23,43,67,.13);
        }
        .specialty-main {
          position:relative;
          z-index:1;
          width:100%;
          min-height:270px;
          padding:18px !important;
          justify-content:flex-end;
          background:linear-gradient(180deg,rgba(9,28,49,.02) 20%,rgba(9,28,49,.12) 48%,rgba(9,28,49,.88) 100%);
          color:#fff;
        }
        .specialty-art {
          position:absolute;
          inset:0;
          width:100%;
          height:100%;
          margin:0;
          border-radius:0;
          display:grid;
          place-items:center;
          background:linear-gradient(145deg,#E6F1FF,#B8D3F2);
        }
        .specialty-emoji {
          position:absolute;
          z-index:1;
          top:50%;
          left:50%;
          transform:translate(-50%,-58%);
          font-size:clamp(92px,19vw,150px);
          line-height:1;
          filter:drop-shadow(0 12px 14px rgba(10,35,60,.22));
        }
        .specialty-orbit { width:72%; height:72%; border:1px solid rgba(255,255,255,.48); box-shadow:0 0 0 18px rgba(255,255,255,.10),0 0 0 38px rgba(255,255,255,.07); }
        .specialty-label { position:relative; z-index:2; color:rgba(255,255,255,.82); font-size:9px; letter-spacing:1.3px; }
        .specialty-main h3 { position:relative; z-index:2; margin:6px 0 !important; color:#fff !important; font-size:15px !important; line-height:1.25; text-shadow:0 2px 8px rgba(0,0,0,.25); }
        .specialty-main p { position:relative; z-index:2; color:rgba(255,255,255,.82) !important; font-size:10px !important; margin:0 0 8px !important; }
        .specialty-main .specialty-semester { position:relative; z-index:2; background:rgba(255,255,255,.19); color:#fff; border:1px solid rgba(255,255,255,.28); backdrop-filter:blur(8px); }
        .specialty-footer { position:absolute; z-index:3; left:0; right:0; bottom:0; margin:0; padding:10px 14px; border:0; color:#fff; background:rgba(8,27,46,.28); backdrop-filter:blur(9px); }
        .specialty-arrow { color:#17365D; background:#fff; }
        .specialty-card[data-theme="cardio"] .specialty-art,.specialty-card[data-theme="hemato"] .specialty-art { background:linear-gradient(145deg,#F8B8C1,#B93F61); }
        .specialty-card[data-theme="neuro"] .specialty-art { background:linear-gradient(145deg,#D4C8FF,#6652A7); }
        .specialty-card[data-theme="parasito"] .specialty-art,.specialty-card[data-theme="microbio"] .specialty-art { background:linear-gradient(145deg,#C9F0D9,#398A68); }
        .specialty-card[data-theme="pharmaco"] .specialty-art { background:linear-gradient(145deg,#C9E4FF,#477BB8); }
        .specialty-card[data-theme="respiratoire"] .specialty-art,.specialty-card[data-theme="physio"] .specialty-art { background:linear-gradient(145deg,#BDEBF0,#287F91); }
        .specialty-card[data-theme="biochimie"] .specialty-art,.specialty-card[data-theme="genetique"] .specialty-art { background:linear-gradient(145deg,#FFE3AD,#B77A2C); }
        .specialty-card[data-theme="odontologie"] .specialty-art { background:linear-gradient(145deg,#CDEBFA,#397EA5); }
        .specialty-card[data-theme="histo-embryo"] .specialty-art { background:linear-gradient(145deg,#F7D6E8,#A64D7B); }
        .specialty-card[data-theme="semiologie"] .specialty-art { background:linear-gradient(145deg,#D8E8F7,#426D9C); }
        .specialty-card[data-theme="soins-infirmiers"] .specialty-art { background:linear-gradient(145deg,#D7F1ED,#398B83); }
        .specialty-card[data-theme="biophysique"] .specialty-art { background:linear-gradient(145deg,#D9E8FF,#536FAE); }
        .specialty-card[data-theme="physique"] .specialty-art { background:linear-gradient(145deg,#DCE4F7,#596A9D); }
        .specialty-card[data-theme="anglais"] .specialty-art { background:linear-gradient(145deg,#F6D9DE,#A83D52); }
        .specialty-card[data-theme="mathematiques"] .specialty-art { background:linear-gradient(145deg,#D8EBDD,#43805B); }
        .specialty-card[data-theme="physique"] .specialty-emoji { font-size:clamp(48px,10vw,82px); font-weight:800; letter-spacing:-4px; }
        .specialty-card[data-theme="mathematiques"] .specialty-emoji { font-size:clamp(110px,22vw,160px); font-weight:800; }
        .dark-mode .specialty-card { background:#172536; }
        @media (max-width:600px) {
          .specialty-card,.specialty-main { min-height:245px; }
          .specialty-main { padding:14px !important; }
          .specialty-emoji { font-size:clamp(86px,23vw,124px); }
          .specialty-main h3 { font-size:13px !important; }
        }
        `}</style>

      {pdfOuvert && (
        /\.(pptx?)$/i.test(pdfOuvert.split(/[?#]/)[0]) ? (
          <PptxViewer
            url={pdfOuvert}
            onClose={() => setPdfOuvert(null)}
          />
        ) : (
          <PdfViewer
            url={pdfOuvert}
            onClose={() => setPdfOuvert(null)}
          />
        )
      )}

    </main>
  );
    }
