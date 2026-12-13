# QoS Lab — Quality of Service Lab

<p align="center"><img src="docs/qoslab-logo.png" alt="QoS Lab — Quality of Service Lab" width="480"></p>

Projet 4 — **Simulateur de trafic multimédia IP**
Application web qui génère des flux **voix, vidéo et data** simulés, permet de **tester la QoS sur différents scénarios** et intègre des outils de mesure : **latence, jitter, bande passante, pertes de paquets et MOS**.

![Dashboard](docs/screenshots/dashboard.png)

---

## 1. Démarrage rapide

```bash
pip install -r requirements.txt
python run.py                # ouvre http://127.0.0.1:8000
```

* Documentation interactive de l'API : <http://127.0.0.1:8000/docs>
* Sans aucune installation : `python run.py --lite` (serveur 100 % bibliothèque standard ; le temps réel passe alors par REST au lieu du WebSocket).
* Windows : double-cliquer sur `start.bat` — Linux/macOS : `./start.sh`.
* Tests : `python -m unittest discover -s tests -v`

### Connexion
L'application est protégée par une page de connexion. Le seul compte autorisé est **khadijabensaad4@gmail.com** (modifiable avec la variable `QOSLAB_EMAIL`).

* Au premier `python run.py`, le terminal demande de choisir le mot de passe (8 caractères minimum).
* Pour le changer plus tard : `python run.py --set-password` (toutes les sessions ouvertes sont alors fermées).
* Le mot de passe n'est jamais stocké en clair : il est haché (PBKDF2-SHA256 avec sel) dans `data/auth.json`, fichier ignoré par git.
* La session dure 12 h (cookie HttpOnly, SameSite=Strict). Après 5 essais ratés en 5 minutes, la connexion est bloquée quelques minutes.

Python ≥ 3.10. Le moteur de simulation n'a **aucune dépendance** ; FastAPI/uvicorn servent l'API et le WebSocket, ReportLab génère les PDF.

---

## 2. Fonctionnalités

L'interface garde **4 écrans**, en thème clair ou sombre, avec une barre de contrôle commune (état, scénario, politique QoS FIFO / PQ / WFQ / LLQ, vitesse, Démarrer / Pause / Arrêter). Le logo est vivant : l'aiguille de son cadran suit le score de santé du réseau pendant la simulation.

| Écran | Contenu |
|---|---|
| **Dashboard** | Score de santé et verdict, réseau 3D miniature, 5 indicateurs avec mini-courbes (latence, jitter, bande passante, pertes, MOS), courbes par classe, répartition du débit, alertes. |
| **Topologie** | Le réseau complet en 3D : sources voix / vidéo / data → switch → routeur R1 (une tour par file d'attente) → lien WAN → routeur R2 → passerelle VoIP, clients vidéo, serveurs data. Paquets en cubes colorés, paquets perdus en rouge qui tombent. Un clic sur un équipement ouvre ses mesures et ses réglages à chaud ; ajout / suppression de flux ; tableau des flux. |
| **Scenario Builder** | Les 8 scénarios en cartes (charge du lien visible), puis trafic, réseau et QoS en trois colonnes. Lancer en direct, simulation rapide, ou comparaison sans / avec QoS. |
| **Rapports** | Historique (SQLite), export **PDF** / **CSV**, et l'**analyse** de chaque simulation : mesures par classe, origine de la latence, MOS, recommandations, comparaison sans / avec QoS. |

**Temps réel** : la simulation avance par tranches toutes les 200 ms (vitesse ×1, ×2, ×4). On peut **activer la QoS, changer la bande passante, ajouter un flux… pendant la simulation** et voir immédiatement l'effet.

### Les 8 scénarios

1. **Réseau normal** — 2 flux voix, 1 vidéo, 3 data sur 100 Mbit/s : réseau stable.
2. **Congestion** — 15 Mbit/s demandés (voix 2 + vidéo 8 + data 5) pour 10 Mbit/s : file pleine, retards, pertes.
3. **Surcharge streaming vidéo** — balayage 1 / 5 / 10 / 20 flux vidéo.
4. **VoIP sous stress** — TCP remplit un buffer surdimensionné (*bufferbloat*) : latence voix > 150 ms, MOS < 4.
5. **Priorité QoS activée** — démonstration principale : sans QoS vs LLQ (voix prioritaire).
6. **Pertes de paquets** — balayage 0 / 1 / 5 / 10 % ; la QoS ne corrige pas les pertes du lien.
7. **Forte latence** — balayage 10 / 50 / 100 / 200 ms ; seuil de 150 ms (ITU-T G.114), débit TCP limité par le RTT.
8. **Scénario personnalisé** — point de départ libre : tout se règle dans le laboratoire.

### Démonstration conseillée (5 minutes)
1. **Scenario Builder** → carte **Congestion réseau** → *Démarrer en direct*. Dans la **Topologie**, les tours du routeur R1 se remplissent et des paquets rouges tombent.
2. Pendant la simulation, choisir **LLQ** dans la barre de contrôle : la latence et les pertes voix chutent en quelques secondes, l'aiguille du logo remonte.
3. **Dashboard** : indicateurs, courbes et alertes. *Arrêter* → l'analyse s'ouvre depuis **Rapports**.
4. Onglet **Sans / avec QoS** → *Lancer la comparaison*.
5. **Rapports** → télécharger le PDF.

---

## 3. Modèle de simulation

Simulation **à événements discrets** (même principe que SimPy, implémenté dans `backend/simulation/engine.py`) : chaque paquet est suivi individuellement — émission, mise en file, sérialisation, propagation, réception ou perte.

```
Sources ──► Switch ──► [ Routeur R1 : buffer + ordonnanceur ] ══ lien goulot (bande passante) ══► WAN (latence, gigue, pertes) ──► R2 ──► Récepteurs
```

| Trafic | Modèle |
|---|---|
| **Voix** (RTP/UDP, DSCP EF) | 1 paquet toutes les 20 ms par appel ; G.711 = 160 o + 40 o d'en-têtes = **80 kbit/s IP** ; G.729 (24 kbit/s), G.723.1 |
| **Vidéo** (RTP/UDP, AF41) | images à fps constant, GOP de 30, images I ≈ 4× les P, taille VBR (log-normale), fragmentation en paquets de 1356 o émis en rafale |
| **Data** (BE) | **TCP Reno simplifié** (slow start, AIMD, réaction aux pertes ≈ 1 RTT) ou UDP de Poisson non réactif |

| Ordonnanceur | Comportement |
|---|---|
| **FIFO** | file unique, *tail-drop* — sans QoS |
| **PQ** | priorité stricte voix > vidéo > data (risque de famine) |
| **WFQ** | files pondérées (Deficit Round Robin) |
| **LLQ** | file prioritaire voix bornée par un *policer* + CBWFQ vidéo/data (modèle Cisco) |

Avec QoS, le buffer est partagé : chaque classe a un plafond et un paquet prioritaire peut évincer un paquet moins prioritaire (*push-out* selon la précédence DSCP).

### Mesures
* **Latence** = t_réception − t_émission (one-way, ms), moyenne, p50/p95/p99/max.
* **Jitter** RFC 3550 par appel/session : `J ← J + (|D| − J) / 16`.
* **Débit** = bits reçus / durée ; **pertes** = perdus / (reçus + perdus), par cause (buffer, lien, policer).
* **MOS estimé** — E-model ITU-T G.107 simplifié (Ie/Bpl : G.113). *C'est une estimation à partir des paramètres réseau simulés.*
* **Seuils** — voix/vidéo : latence ≤ 150 ms, jitter ≤ 30 ms, pertes ≤ 1 % ; data : latence ≤ 400 ms, pertes ≤ 2 %.
* **Score de santé** 0–100 pondéré (voix 40 %, vidéo 35 %, data 25 %).

La même graine aléatoire rejoue exactement le même trafic : la comparaison avec/sans QoS est équitable.

---

## 4. Architecture

```
multimedia-ip-simulator/
├── run.py                      lanceur (FastAPI, ou mode lite)
├── backend/
│   ├── config.py               codecs, profils, DSCP, seuils, validation des scénarios
│   ├── app.py                  API FastAPI + WebSocket /ws/live
│   ├── lite_server.py          même API REST, sans dépendance
│   ├── api/handlers.py         logique des endpoints (indépendante du framework)
│   ├── simulation/             ── MEMBRE 1
│   │   ├── engine.py           moteur à événements discrets + paquet
│   │   ├── traffic.py          générateurs voix / vidéo / data (TCP, UDP)
│   │   ├── network.py          routeur, files FIFO/PQ/WFQ/LLQ, lien WAN
│   │   └── simulator.py        assemblage, exécution batch / live, modifications à chaud
│   ├── qos/                    ── MEMBRE 2
│   │   ├── metrics.py          latence, jitter, débit, pertes, fenêtres, résumé
│   │   ├── mos.py              E-model, seuils, score de santé
│   │   └── advisor.py          QoS Smart Advisor (règles + patchs de configuration)
│   ├── scenarios/presets.py    les 8 scénarios + balayages
│   └── services/               comparaison, sweep, optimisation, live, historique, rapports PDF/CSV
├── frontend/                   ── MEMBRE 3 (HTML/CSS/JS modules, sans build ni dépendance)
│   ├── index.html, css/style.css
│   └── js/ app.js (navigation, thème) · api.js (REST + WebSocket) · store.js (état) · charts.js (SVG)
│           scene3d.js (réseau 3D isométrique) · logo.js (logo vivant) · pages/ (dashboard, topology, builder, reports, analysis)
├── tests/test_simulator.py
└── docs/API.md
```

Le frontend n'utilise aucune bibliothèque externe (graphiques SVG faits maison) : il fonctionne hors ligne, ce qui est pratique en salle de démonstration.

### Répartition du travail (3 membres)
* **Membre 1 — Simulation & trafic** : `backend/simulation/`, `backend/scenarios/`.
* **Membre 2 — QoS, analyse & optimisation** : `backend/qos/`, `backend/services/`, rapports.
* **Membre 3 — Frontend & expérience utilisateur** : `frontend/`.
* Contrat d'interface commun : format des scénarios (`config.py`) et des résultats (`docs/API.md`).

### Reprise du premier prototype
Les fonctions du premier prototype (`calculate_average_latency`, `calculate_jitter`, `calculate_bandwidth`, `calculate_packet_loss`, `calculate_improvement`) sont conservées dans `backend/qos/metrics.py`, mais elles sont désormais appliquées à de vrais paquets simulés et non à des valeurs aléatoires.
