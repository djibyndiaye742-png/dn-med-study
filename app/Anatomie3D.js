"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { supabase } from "../lib/supabase";

import {
  Eye,
  EyeOff,
  ZoomIn,
  ZoomOut,
  ArrowUp,
  ArrowDown,
  Info,
  Layers,
  X,
} from "lucide-react";

/* =========================================================
   HUMAN ATLAS — DN MED STUDY
========================================================= */

const SYSTEMS = {
  skeletal: { name: "Système squelettique", color: "#E8D8B8" },
  muscular: { name: "Système musculaire", color: "#C96B68" },
  arterial: { name: "Système artériel", color: "#E53935" },
  venous: { name: "Système veineux", color: "#3979D8" },
  nervous: { name: "Système nerveux", color: "#F4D35E" },
  digestive: { name: "Système digestif", color: "#D99A52" },
  respiratory: { name: "Système respiratoire", color: "#D98AA8" },
  urinary: { name: "Système urinaire", color: "#9A79C8" },
  reproductive: { name: "Système reproducteur", color: "#B67A9B" },
  lymphatic: { name: "Système lymphatique", color: "#77B99A" },
  endocrine: { name: "Système endocrinien", color: "#E8B65C" },
  integumentary: { name: "Système tégumentaire", color: "#D7A58A" },
  connective: { name: "Tissus conjonctifs", color: "#AEC3BB" },
  sensory: { name: "Organes sensoriels", color: "#72B8C8" },
  cardiac: { name: "Système cardiaque", color: "#D94B55" },
};

const BACKGROUND = "#101827";

/* =========================================================
   CHARGEMENT DES DONNÉES ANATOMIQUES
========================================================= */

async function loadAtlas() {
  const response = await fetch("/models/atlas.json");

  if (!response.ok) {
    throw new Error("Impossible de charger /models/atlas.json");
  }

  const atlas = await response.json();

  if (!Array.isArray(atlas.parts) || !Array.isArray(atlas.chunks)) {
    throw new Error("Le manifeste anatomique est invalide.");
  }

  if (atlas.parts.length !== 2234) {
    throw new Error(
      `Nombre de structures inattendu : ${atlas.parts.length}`
    );
  }

  const root = new THREE.Group();
  root.name = "HumanAtlas";

  const materials = {};

  Object.entries(SYSTEMS).forEach(([id, system]) => {
    materials[id] = new THREE.MeshStandardMaterial({
      color: system.color,
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
  });

  const chunkBuffers = [];

  for (let i = 0; i < atlas.chunks.length; i++) {
    const chunk = atlas.chunks[i];
    const filename = chunk.url.split("/").pop();

    const fileResponse = await fetch(
      `/models/${encodeURIComponent(filename)}`
    );

    if (!fileResponse.ok) {
      throw new Error(`Impossible de charger le modèle ${filename}`);
    }

    const buffer = await fileResponse.arrayBuffer();

    if (buffer.byteLength !== chunk.bytes) {
      throw new Error(`Taille incorrecte pour ${filename}`);
    }

    chunkBuffers.push(buffer);
  }

  for (const part of atlas.parts) {
    const buffer = chunkBuffers[part.chunk];

    if (!buffer) {
      throw new Error(`Bloc introuvable pour ${part.name}`);
    }

    const positions = new Float32Array(
      buffer,
      part.positions,
      part.vertexCount * 3
    );

    const normals = new Int16Array(
      buffer,
      part.normals,
      part.vertexCount * 3
    );

    const indices = new Uint32Array(
      buffer,
      part.indices,
      part.indexCount
    );

    const geometry = new THREE.BufferGeometry();

    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3)
    );

    geometry.setAttribute(
      "normal",
      new THREE.BufferAttribute(normals, 3, true)
    );

    geometry.setIndex(new THREE.BufferAttribute(indices, 1));

    const system = part.system || "connective";

    const material =
      materials[system] ||
      new THREE.MeshStandardMaterial({
        color: "#B8B8B8",
        roughness: 0.75,
        side: THREE.DoubleSide,
      });

    const mesh = new THREE.Mesh(geometry, material);

    mesh.name = part.name;

    mesh.userData = {
      id: part.id,
      name: part.name,
      conceptId: part.conceptId,
      system,
      baseMaterial: material,
    };

    mesh.visible = false;

    root.add(mesh);
  }

  const bounds = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();

  bounds.getCenter(center);
  bounds.getSize(size);

  root.position.sub(center);

  const maxDimension = Math.max(size.x, size.y, size.z);
  const scale = maxDimension > 0 ? 2.7 / maxDimension : 1;

  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);

  return {
    root,
    atlas,
    materials,
  };
}

/* =========================================================
   SCÈNE 3D — SÉLECTION ET EXPLORATION ANATOMIQUE
========================================================= */

function AnatomicalScene({
  model,
  visibleSystems,
  selectedConcept,
  isolate,
  dissect,
  onSelect,
  controlsRef,
}) {
  const { camera, gl } = useThree();

  const raycaster = useMemo(
    () => new THREE.Raycaster(),
    []
  );

  /* AFFICHAGE DES STRUCTURES */

  useEffect(() => {
    if (!model) return;

    model.root.traverse((object) => {
      if (!object.isMesh) return;

      const system = object.userData.system;
      const systemVisible = visibleSystems.includes(system);

      const objectKey =
        object.userData.conceptId ?? object.userData.id;

      const selected =
        selectedConcept != null &&
        objectKey === selectedConcept;

      const hiddenByDissection =
        dissect && selected;

      object.visible =
        systemVisible &&
        (!isolate || !selectedConcept || selected) &&
        !hiddenByDissection;
    });
  }, [
    model,
    visibleSystems,
    selectedConcept,
    isolate,
    dissect,
  ]);

  /* MISE EN ÉVIDENCE DE LA STRUCTURE SÉLECTIONNÉE */

  useEffect(() => {
    if (!model) return;

    model.root.traverse((object) => {
      if (!object.isMesh) return;

      const baseMaterial = object.userData.baseMaterial;

      if (!baseMaterial) return;

      if (object.material !== baseMaterial) {
        object.material.dispose();
        object.material = baseMaterial;
      }

      const objectKey =
        object.userData.conceptId ?? object.userData.id;

      if (
        selectedConcept != null &&
        objectKey === selectedConcept &&
        !dissect
      ) {
        const highlighted = baseMaterial.clone();

        highlighted.emissive = new THREE.Color("#00C8FF");
        highlighted.emissiveIntensity = 0.55;
        highlighted.color = baseMaterial.color.clone();

        object.material = highlighted;
      }
    });
  }, [model, selectedConcept, dissect]);

  /* DÉTECTION DES TOUCHERS SUR LE MODÈLE */

  useEffect(() => {
    if (!model) return;

    const canvas = gl.domElement;
    let startPointer = null;

    const handlePointerDown = (event) => {
      startPointer = {
        x: event.clientX,
        y: event.clientY,
        id: event.pointerId,
      };
    };

    const handlePointerCancel = () => {
      startPointer = null;
    };

    const handlePointerUp = (event) => {
      if (
        !startPointer ||
        startPointer.id !== event.pointerId
      ) {
        startPointer = null;
        return;
      }

      const distance = Math.hypot(
        event.clientX - startPointer.x,
        event.clientY - startPointer.y
      );

      startPointer = null;

      // Ne pas sélectionner lorsque l'utilisateur fait tourner le corps.
      if (distance > 8) return;

      const rect = canvas.getBoundingClientRect();

      if (!rect.width || !rect.height) return;

      const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -(((event.clientY - rect.top) / rect.height) * 2 - 1)
      );

      camera.updateMatrixWorld(true);
      model.root.updateMatrixWorld(true);

      raycaster.setFromCamera(pointer, camera);

      const intersections = raycaster.intersectObjects(
        model.root.children,
        true
      );

      const isVisible = (object) => {
        let current = object;

        while (current) {
          if (!current.visible) return false;

          if (current === model.root) break;

          current = current.parent;
        }

        return true;
      };

      const hit = intersections.find(({ object }) => {
        return (
          object.isMesh &&
          object.userData?.id != null &&
          isVisible(object)
        );
      });

      if (!hit) return;

      // Position du point touché sur l'écran.
      const projectedPoint = hit.point.clone().project(camera);

      const screenX =
        ((projectedPoint.x + 1) / 2) * rect.width;

      const screenY =
        ((1 - projectedPoint.y) / 2) * rect.height;

      const {
        baseMaterial,
        ...partData
      } = hit.object.userData;

      onSelect({
        ...partData,
        screenX,
        screenY,
        viewerWidth: rect.width,
        viewerHeight: rect.height,
      });
    };

    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointerup", handlePointerUp);
    canvas.addEventListener("pointercancel", handlePointerCancel);

    return () => {
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointerup", handlePointerUp);
      canvas.removeEventListener("pointercancel", handlePointerCancel);
    };
  }, [model, gl, camera, raycaster, onSelect]);

  if (!model) return null;

  return (
    <>
      <ambientLight intensity={1.15} />

      <directionalLight
        position={[4, 6, 5]}
        intensity={2.1}
      />

      <directionalLight
        position={[-4, 2, -4]}
        intensity={1}
      />

      <directionalLight
        position={[0, -3, 4]}
        intensity={0.5}
      />

      <primitive object={model.root} />

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.07}
        rotateSpeed={0.75}
        zoomSpeed={0.85}
        minDistance={0.8}
        maxDistance={10}
        target={[0, 0, 0]}
      />
    </>
  );
}

/* =========================================================
   COMPOSANT PRINCIPAL
========================================================= */

export default function Anatomie3D() {
  const [authChecked, setAuthChecked] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const [model, setModel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  /* Tous les systèmes visibles sauf le tégumentaire */

  const [visibleSystems, setVisibleSystems] = useState(() =>
    Object.keys(SYSTEMS).filter(
      (systemId) => systemId !== "integumentary"
    )
  );

  const [selected, setSelected] = useState(null);
  const [isolate, setIsolate] = useState(false);
  const [dissect, setDissect] = useState(false);
  const [showInfo, setShowInfo] = useState(true);

  const controlsRef = useRef(null);

  /* =====================================================
     AUTHENTIFICATION SUPABASE
  ===================================================== */

  useEffect(() => {
    let active = true;
    let redirectStarted = false;

    const redirectToLogin = () => {
      if (!active || redirectStarted) return;

      redirectStarted = true;
      window.location.replace("/connexion");
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (session?.user) {
        redirectStarted = false;
        setIsAuthenticated(true);
        setAuthChecked(true);
        return;
      }

      if (event === "INITIAL_SESSION" || event === "SIGNED_OUT") {
        setIsAuthenticated(false);
        setAuthChecked(true);
        redirectToLogin();
      }
    });

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;

        if (error) {
          console.error("Erreur de session Supabase :", error);
          setIsAuthenticated(false);
          setAuthChecked(true);
          redirectToLogin();
          return;
        }

        if (data.session?.user) {
          redirectStarted = false;
          setIsAuthenticated(true);
          setAuthChecked(true);
        } else {
          setIsAuthenticated(false);
          setAuthChecked(true);
          redirectToLogin();
        }
      })
      .catch((error) => {
        if (!active) return;

        console.error("Impossible de vérifier la session :", error);

        setIsAuthenticated(false);
        setAuthChecked(true);
        redirectToLogin();
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  /* =====================================================
     CHARGEMENT DE L'ATLAS
  ===================================================== */

  useEffect(() => {
    if (!authChecked || !isAuthenticated) return;

    let cancelled = false;

    async function start() {
      try {
        setLoading(true);
        setError("");

        const result = await loadAtlas();

        if (cancelled) {
          result.root.traverse((object) => {
            if (object.isMesh) {
              object.geometry.dispose();
            }
          });

          return;
        }

        setModel(result);
      } catch (err) {
        console.error(err);

        if (!cancelled) {
          setError(
            err.message ||
              "Une erreur est survenue pendant le chargement."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    start();

    return () => {
      cancelled = true;
    };
  }, [authChecked, isAuthenticated]);

  /* =====================================================
     ACTIONS DE SÉLECTION
  ===================================================== */

  const handleSelect = useCallback((part) => {
    setSelected({ ...part });
    setShowInfo(true);
    setIsolate(false);
    setDissect(false);
  }, []);

  const closeSelection = () => {
    setSelected(null);
    setIsolate(false);
    setDissect(false);
  };

  /* =====================================================
     GESTION DES SYSTÈMES
  ===================================================== */

  const toggleSystem = useCallback((systemId) => {
    setVisibleSystems((previous) => {
      if (previous.includes(systemId)) {
        return previous.filter((item) => item !== systemId);
      }

      return [...previous, systemId];
    });
  }, []);

  const showAllSystems = () => {
    setVisibleSystems(Object.keys(SYSTEMS));
    setIsolate(false);
    setDissect(false);
  };

  const hideAllSystems = () => {
    setVisibleSystems([]);
    setSelected(null);
    setIsolate(false);
    setDissect(false);
  };

  /* =====================================================
     ISOLER UNE STRUCTURE
  ===================================================== */

  const isolateStructure = () => {
    if (!selected) return;

    setVisibleSystems((previous) => {
      if (!previous.includes(selected.system)) {
        return [...previous, selected.system];
      }

      return previous;
    });

    setDissect(false);
    setIsolate(true);
  };

  /* =====================================================
     DISSÉQUER UNE STRUCTURE
     Masque la structure sélectionnée pour observer
     les structures situées derrière.
  ===================================================== */

  const dissectStructure = () => {
    if (!selected) return;

    setVisibleSystems((previous) => {
      if (!previous.includes(selected.system)) {
        return [...previous, selected.system];
      }

      return previous;
    });

    setIsolate(false);
    setDissect(true);
  };

  const restoreStructure = () => {
    setIsolate(false);
    setDissect(false);
  };

  /* =====================================================
     ZOOM
  ===================================================== */

  const zoomIn = () => {
    const controls = controlsRef.current;

    if (!controls) return;

    const camera = controls.object;
    const direction = new THREE.Vector3();

    direction.subVectors(camera.position, controls.target);
    direction.multiplyScalar(0.8);

    camera.position.copy(
      controls.target.clone().add(direction)
    );

    controls.update();
  };

  const zoomOut = () => {
    const controls = controlsRef.current;

    if (!controls) return;

    const camera = controls.object;
    const direction = new THREE.Vector3();

    direction.subVectors(camera.position, controls.target);
    direction.multiplyScalar(1.25);

    camera.position.copy(
      controls.target.clone().add(direction)
    );

    controls.update();
  };

  /* =====================================================
     DÉPLACEMENT VERTICAL
  ===================================================== */

  const moveViewUp = () => {
    const controls = controlsRef.current;

    if (!controls) return;

    const camera = controls.object;

    camera.position.y += 0.25;
    controls.target.y += 0.25;

    controls.update();
  };

  const moveViewDown = () => {
    const controls = controlsRef.current;

    if (!controls) return;

    const camera = controls.object;

    camera.position.y -= 0.25;
    controls.target.y -= 0.25;

    controls.update();
  };

  const selectedSystem = selected
    ? SYSTEMS[selected.system]?.name || selected.system
    : "";

  /* POSITION DE LA PETITE FICHE À CÔTÉ DU POINT TOUCHÉ */

  const popupLeft = selected
    ? Math.max(
        8,
        Math.min(
          selected.screenX + 14,
          (selected.viewerWidth || 300) - 198
        )
      )
    : 8;

  const popupTop = selected
    ? Math.max(
        8,
        Math.min(
          selected.screenY - 24,
          (selected.viewerHeight || 570) - 155
        )
      )
    : 8;

  /* =====================================================
     ATTENTE AUTHENTIFICATION
  ===================================================== */

  if (!authChecked || !isAuthenticated) {
    return (
      <div style={loadingPageStyle}>
        <div className="dn-spinner" />
        <strong>Vérification de votre connexion...</strong>

        <style jsx>{`
          .dn-spinner {
            width: 34px;
            height: 34px;
            border: 4px solid #D5DFEA;
            border-top-color: #2563EB;
            border-radius: 50%;
            animation: dnSpin 1s linear infinite;
          }

          @keyframes dnSpin {
            to {
              transform: rotate(360deg);
            }
          }
        `}</style>
      </div>
    );
  }

  /* =====================================================
     INTERFACE PRINCIPALE
  ===================================================== */

  return (
    <div className="anatomy-container">

      {/* EN-TÊTE */}

      <header className="anatomy-header">
        <div>
          <h2>Anatomie 3D</h2>
          <p>Exploration anatomique interactive</p>
        </div>

        <span className="atlas-badge">Human Atlas</span>
      </header>

      {/* MODÈLE 3D — PLEINE LARGEUR */}

      <div className="viewer">

        {loading && (
          <div className="viewer-message">
            <div className="dn-spinner" />
            <strong>Chargement de l'anatomie...</strong>
            <span>Préparation des structures 3D</span>
          </div>
        )}

        {error && (
          <div className="viewer-error">
            <strong>Erreur de chargement</strong>
            <p>{error}</p>
            <small>
              Vérifie la présence de atlas.json et des fichiers
              body-*.bin dans public/models/.
            </small>
          </div>
        )}

        {!error && model && (
          <Canvas
            camera={{
              position: [0, 0, 4.8],
              fov: 36,
              near: 0.01,
              far: 100,
            }}
            gl={{
              antialias: true,
              alpha: false,
            }}
            dpr={[1, 1.5]}
            style={{
              width: "100%",
              height: "100%",
              touchAction: "none",
            }}
          >
            <color
              attach="background"
              args={[BACKGROUND]}
            />

            <AnatomicalScene
              model={model}
              visibleSystems={visibleSystems}
              selectedConcept={
                selected?.conceptId ??
                selected?.id ??
                null
              }
              isolate={isolate}
              dissect={dissect}
              onSelect={handleSelect}
              controlsRef={controlsRef}
            />
          </Canvas>
        )}

        {/* PETITE FICHE À CÔTÉ DE LA STRUCTURE TOUCHÉE */}

        {selected && showInfo && (
          <div
            className="selected-popup"
            style={{
              left: `${popupLeft}px`,
              top: `${popupTop}px`,
            }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="popup-heading">
              <span>STRUCTURE SÉLECTIONNÉE</span>

              <button
                onClick={closeSelection}
                title="Fermer"
                aria-label="Fermer les informations"
                className="close-button"
              >
                <X size={14} />
              </button>
            </div>

            <h3>{selected.name}</h3>

            <span className="selected-system">
              {selectedSystem}
            </span>

            <div className="selected-actions">
              <button
                onClick={isolateStructure}
                className="isolate-button"
              >
                Isoler
              </button>

              <button
                onClick={dissectStructure}
                className="dissect-button"
              >
                Disséquer
              </button>
            </div>

            {(isolate || dissect) && (
              <button
                onClick={restoreStructure}
                className="restore-button"
              >
                Restaurer le corps
              </button>
            )}
          </div>
        )}

        {/* COMMANDES DU MODÈLE */}

        <div className="viewer-controls">

          <button
            onClick={zoomIn}
            title="Zoom avant"
            aria-label="Zoom avant"
            style={controlButton}
          >
            <ZoomIn size={18} />
          </button>

          <button
            onClick={zoomOut}
            title="Zoom arrière"
            aria-label="Zoom arrière"
            style={controlButton}
          >
            <ZoomOut size={18} />
          </button>

          <div className="control-separator" />

          <button
            onClick={moveViewUp}
            title="Déplacer vers le haut"
            aria-label="Déplacer vers le haut"
            style={controlButton}
          >
            <ArrowUp size={18} />
          </button>

          <button
            onClick={moveViewDown}
            title="Déplacer vers le bas"
            aria-label="Déplacer vers le bas"
            style={controlButton}
          >
            <ArrowDown size={18} />
          </button>

          <div className="control-separator" />

          <button
            onClick={() => setShowInfo((value) => !value)}
            title="Informations"
            aria-label="Informations"
            style={controlButton}
          >
            <Info size={18} />
          </button>
        </div>

        {!loading &&
          !error &&
          visibleSystems.length === 0 && (
            <div className="empty-viewer-message">
              Active un système pour afficher les structures.
            </div>
          )}
      </div>

      {/* SYSTÈMES ANATOMIQUES — SOUS LE MODÈLE */}

      <section className="systems-section">

        <div className="systems-heading">
          <h3>
            <Layers size={19} />
            Systèmes anatomiques
          </h3>

          <span>{visibleSystems.length}/15 affichés</span>
        </div>

        <div className="systems-actions">
          <button onClick={showAllSystems}>
            Tout afficher
          </button>

          <button onClick={hideAllSystems}>
            Tout masquer
          </button>
        </div>

        <div className="systems-list">
          {Object.entries(SYSTEMS).map(([id, system]) => {
            const active = visibleSystems.includes(id);

            return (
              <button
                key={id}
                onClick={() => toggleSystem(id)}
                className={`system-button ${
                  active ? "active" : ""
                }`}
              >
                <span
                  className="system-dot"
                  style={{
                    background: system.color,
                  }}
                />

                <span className="system-name">
                  {system.name}
                </span>

                {active ? (
                  <Eye size={16} />
                ) : (
                  <EyeOff size={16} />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* AIDE */}

      {showInfo && (
        <section className="help-card">
          <strong>Comment utiliser le modèle ?</strong>

          <p>
            Fais glisser ton doigt sur le corps pour le tourner.
            Utilise deux doigts pour zoomer. Touche une structure
            pour afficher son nom, puis choisis Isoler ou Disséquer
            pour l'explorer.
          </p>
        </section>
      )}

      {/* ATTRIBUTION */}

      <p className="attribution">
        Données anatomiques : BodyParts3D 4.0.
        Licence CC BY 4.0. Adaptation et visualisation
        éducative. Ce modèle ne constitue pas un outil
        de diagnostic médical.
      </p>

      <style jsx>{`

        .anatomy-container {
          width: 100%;
          background: #F4F6FA;
          border-radius: 16px;
          overflow: hidden;
          color: #172337;
          font-family: Arial, sans-serif;
        }

        .anatomy-header {
          padding: 15px 17px;
          background: #10243A;
          color: white;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }

        .anatomy-header h2 {
          font-size: 20px;
          font-weight: 800;
          margin: 0;
        }

        .anatomy-header p {
          margin: 4px 0 0;
          font-size: 11px;
          color: #B9C8D9;
        }

        .atlas-badge {
          background: #1E3B59;
          padding: 6px 10px;
          border-radius: 20px;
          font-size: 11px;
          white-space: nowrap;
        }

        /* MODÈLE EN PLEINE LARGEUR */

        .viewer {
          position: relative;
          width: 100%;
          height: 570px;
          background: ${BACKGROUND};
          overflow: hidden;
        }

        .viewer-message,
        .viewer-error {
          position: absolute;
          inset: 0;
          z-index: 5;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 12px;
          padding: 20px;
          color: white;
          text-align: center;
        }

        .viewer-message span {
          font-size: 11px;
          color: #A9B7C8;
        }

        .viewer-error {
          color: #FFB4B4;
        }

        .viewer-error p {
          font-size: 12px;
        }

        .viewer-error small {
          color: #C5D0DC;
          font-size: 10px;
        }

        /* FICHE FLOTTANTE DE LA STRUCTURE */

        .selected-popup {
          position: absolute;
          z-index: 6;
          width: 184px;
          max-width: calc(100% - 16px);
          padding: 10px;
          background: rgba(255, 255, 255, 0.97);
          border: 1px solid #C9D8EA;
          border-radius: 10px;
          box-shadow: 0 5px 22px rgba(0, 0, 0, 0.28);
          color: #172337;
          pointer-events: auto;
        }

        .popup-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 5px;
        }

        .popup-heading > span {
          font-size: 8px;
          font-weight: 800;
          color: #64748B;
          letter-spacing: 0.2px;
        }

        .close-button {
          width: 23px;
          height: 23px;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 0;
          border-radius: 6px;
          background: #F1F5F9;
          color: #334155;
          cursor: pointer;
        }

        .selected-popup h3 {
          font-size: 12px;
          line-height: 1.35;
          color: #1D4ED8;
          margin: 7px 0;
          overflow-wrap: anywhere;
        }

        .selected-system {
          display: inline-block;
          padding: 4px 6px;
          border-radius: 5px;
          background: #EFF6FF;
          color: #1E40AF;
          font-size: 9px;
          font-weight: 700;
        }

        .selected-actions {
          display: flex;
          gap: 5px;
          margin-top: 9px;
        }

        .isolate-button,
        .dissect-button,
        .restore-button {
          padding: 6px 8px;
          border: 0;
          border-radius: 6px;
          font-size: 9px;
          font-weight: 700;
          cursor: pointer;
        }

        .isolate-button {
          background: #2563EB;
          color: white;
          flex: 1;
        }

        .dissect-button {
          background: #10243A;
          color: white;
          flex: 1;
        }

        .restore-button {
          width: 100%;
          margin-top: 6px;
          background: #E2E8F0;
          color: #334155;
        }

        /* COMMANDES DU MODÈLE */

        .viewer-controls {
          position: absolute;
          right: 10px;
          bottom: 12px;
          display: flex;
          flex-direction: column;
          gap: 6px;
          z-index: 4;
        }

        .control-separator {
          height: 1px;
          background: #52657A;
          margin: 2px 3px;
        }

        .empty-viewer-message {
          position: absolute;
          left: 8px;
          bottom: 12px;
          max-width: calc(100% - 65px);
          padding: 7px 9px;
          border-radius: 8px;
          background: #203248;
          color: #DCE7F2;
          font-size: 10px;
          z-index: 3;
        }

        /* SYSTÈMES SOUS LE MODÈLE */

        .systems-section {
          padding: 13px;
          background: #F4F6FA;
          border-top: 1px solid #DCE3EC;
        }

        .systems-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          margin-bottom: 10px;
        }

        .systems-heading h3 {
          display: flex;
          align-items: center;
          gap: 7px;
          font-size: 15px;
          margin: 0;
          color: #172337;
        }

        .systems-heading > span {
          font-size: 11px;
          color: #718096;
          white-space: nowrap;
        }

        .systems-actions {
          display: flex;
          gap: 8px;
          margin-bottom: 10px;
        }

        .systems-actions button {
          flex: 1;
          padding: 9px;
          background: #E9EEF5;
          color: #334155;
          border: 1px solid #D8E1EC;
          border-radius: 8px;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }

        .systems-list {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 7px;
          max-height: 270px;
          overflow-y: auto;
          overflow-x: hidden;
          padding: 2px 3px 5px 0;
          overscroll-behavior: contain;
          touch-action: pan-y;
          -webkit-overflow-scrolling: touch;
        }

        .system-button {
          width: 100%;
          min-width: 0;
          display: flex;
          align-items: center;
          gap: 8px;
          text-align: left;
          padding: 10px 8px;
          border-radius: 8px;
          border: 1px solid #DCE3EC;
          background: white;
          color: #26364A;
          cursor: pointer;
          font-size: 11px;
          font-weight: 500;
        }

        .system-button.active {
          border-color: #2563EB;
          background: #EFF6FF;
          font-weight: 700;
        }

        .system-dot {
          width: 10px;
          height: 10px;
          flex-shrink: 0;
          border-radius: 50%;
        }

        .system-name {
          flex: 1;
          min-width: 0;
          overflow-wrap: anywhere;
          line-height: 1.35;
        }

        .system-button :global(svg) {
          flex-shrink: 0;
        }

        /* AIDE ET ATTRIBUTION */

        .help-card {
          margin: 0 13px 10px;
          padding: 11px;
          background: #EFF6FF;
          border: 1px solid #DCEBFA;
          border-radius: 8px;
        }

        .help-card strong {
          color: #1E40AF;
          font-size: 12px;
        }

        .help-card p {
          font-size: 11px;
          line-height: 1.5;
          color: #475569;
          margin: 6px 0 0;
        }

        .attribution {
          font-size: 9px;
          color: #94A3B8;
          line-height: 1.5;
          margin: 0;
          padding: 0 13px 13px;
        }

        .dn-spinner {
          width: 34px;
          height: 34px;
          border: 4px solid #D5DFEA;
          border-top-color: #2563EB;
          border-radius: 50%;
          animation: dnSpin 1s linear infinite;
        }

        @keyframes dnSpin {
          to {
            transform: rotate(360deg);
          }
        }

        @media (max-width: 600px) {
          .viewer {
            height: 570px;
          }

          .anatomy-header {
            padding: 13px;
          }

          .anatomy-header h2 {
            font-size: 18px;
          }

          .viewer-controls {
            right: 7px;
            bottom: 9px;
            gap: 5px;
          }

          .systems-section {
            padding: 10px;
          }

          .systems-list {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 6px;
          }

          .system-button {
            font-size: 10px;
            padding: 9px 6px;
          }

          .selected-popup {
            width: 170px;
          }
        }

        @media (max-width: 380px) {
          .systems-list {
            grid-template-columns: 1fr;
          }

          .selected-popup {
            width: 158px;
            padding: 8px;
          }

          .selected-popup h3 {
            font-size: 11px;
          }
        }

      `}</style>
    </div>
  );
}

/* =========================================================
   STYLES DES BOUTONS
========================================================= */

const loadingPageStyle = {
  minHeight: "300px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexDirection: "column",
  gap: "12px",
  padding: "24px",
  background: "#F4F6FA",
  borderRadius: "16px",
  color: "#172337",
  fontFamily: "Arial, sans-serif",
  textAlign: "center",
};

const controlButton = {
  width: "38px",
  height: "38px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "#263A52",
  color: "white",
  border: "1px solid #52657A",
  borderRadius: "9px",
  cursor: "pointer",
};
