# QoS Lab — simulateur de trafic multimédia IP

**Voir, avant de déployer, comment un réseau traite la voix, la vidéo et les données quand le lien sature, et prouver chiffres à l'appui ce que la QoS change.**

Projet 4 — *Simulateur de trafic multimédia IP* · ISI Tunis, cycle ingénieur DIC

---

## 1. Démonstration vidéo

[![Démonstration de QoS Lab : congestion, activation de la QoS en direct, mesures](docs/demo/apercu.gif)](docs/demo/qoslab-demo.mp4)

▶ **[Regarder la démonstration complète (MP4, 2 min 15, commentée)](docs/demo/qoslab-demo.mp4)**. Une légende accompagne chaque étape et un cadre met en valeur les moments clés. Elle parcourt les 8 scénarios, la topologie 3D, l'inspecteur d'équipement, les réglages à chaud, la simulation rapide, la comparaison sans / avec QoS, les rapports PDF / CSV, le thème sombre et la déconnexion.

---

## 2. Le problème métier

Dans une entreprise, les appels VoIP, les visioconférences, le streaming et les transferts de fichiers passent par **le même lien WAN**. Tant que le lien a de la marge, tout va bien. Dès que la demande dépasse la capacité, le routeur met les paquets en file d'attente puis les jette :

* les **appels** deviennent hachés : latence au-delà de 150 ms, jitter, pertes, et le MOS passe sous 4 ;
* la **vidéo** se fige : des images entières sont perdues ;
* les **transferts** ralentissent, mais ils supportent l'attente.

La **QoS** (Quality of Service) ne crée pas de bande passante. Elle décide **qui passe en premier**. QoS Lab permet de voir cette décision et d'en mesurer l'effet, sans matériel et sans risque pour la production.

### Ce que l'outil aide à décider

| Question | Où trouver la réponse |
|---|---|
| Mon lien est-il assez grand pour ce trafic ? | Jauge de charge du **Scenario Builder**, utilisation du lien en direct |
| La QoS suffit-elle, ou faut-il plus de bande passante ? | Comparaison **sans / avec QoS** et recommandations de l'analyse |
| Quelle politique choisir : PQ, WFQ ou LLQ ? | Barre de contrôle : on change de politique en pleine simulation |
| Combien d'appels simultanés le lien peut-il porter ? | Curseur « appels » et MOS en direct |
| Comment justifier un choix auprès d'un client ou d'un jury ? | Rapport **PDF** exportable |

### Exemple de résultat (scénario « Congestion réseau »)

15 Mbit/s demandés sur un lien de 10 Mbit/s. Même trafic, même graine aléatoire : seule la politique du routeur change.

| Indicateur voix | Sans QoS (FIFO) | Avec QoS (LLQ) |
|---|---|---|
| Latence | 62,6 ms | **12,6 ms** (−80 %) |
| Pertes | 11,3 % | **0,0 %** |
| MOS (qualité perçue, /5) | 3,17 · médiocre | **4,38** · bonne |
| Score de santé du réseau | 35 / 100 | 59 / 100 |

La voix est sauvée, mais les pertes de la data passent de 11 % à 70 % : la QoS **répartit la pénurie**. Pour la supprimer, il faut agrandir le lien, et l'analyse le recommande (« passer à 20 Mbit/s »).

### À qui s'adresse QoS Lab

* **Étudiants et enseignants en réseaux** : un laboratoire visuel pour comprendre files d'attente, DSCP, LLQ et MOS.
* **Ingénieurs réseau et avant-vente** : tester un dimensionnement ou une politique QoS avant de la configurer sur un équipement réel.
* **DSI / chefs de projet** : obtenir un rapport clair pour arbitrer entre achat de bande passante et configuration QoS.

---

## 3. Le parcours en 4 écrans

Une **barre de contrôle** reste visible sur tous les écrans : état et chrono, scénario courant, politique QoS (Sans QoS · PQ · WFQ · LLQ), vitesse ×1 / ×2 / ×4, et les boutons Démarrer / Pause / Arrêter. Tout se règle **pendant** la simulation.

### 3.1 Scenario Builder : choisir et régler

8 scénarios prêts à l'emploi, chacun avec la charge du lien qu'il impose. En dessous, trois colonnes : **Trafic** (flux voix / vidéo / data, protocole, nombre de flux, débit), **Réseau** (bande passante, délai, gigue, pertes, buffer) et **QoS** (politique, ordonnanceur, durée). Trois façons de lancer : en direct, en simulation rapide, ou en comparaison sans / avec QoS.

![Scenario Builder](docs/screenshots/03-builder.png)

### 3.2 Topologie : voir le réseau vivre

Le réseau complet en 3D : **sources → switch → routeur R1 → lien WAN → routeur R2 → passerelle VoIP, clients vidéo, serveurs data**.

* Chaque paquet est un cube coloré (bleu voix, violet vidéo, rose data). Un paquet **perdu devient rouge et tombe**.
* Sur le routeur R1, **une tour par file d'attente** monte avec l'occupation et devient rouge quand le buffer est presque plein.
* Le lien WAN change de couleur selon son utilisation.

**Sans QoS** : toutes les files débordent, des paquets rouges tombent partout.

![Topologie sans QoS](docs/screenshots/04-topologie-congestion.png)

**Avec QoS (LLQ)**, activée en direct : la file voix se vide, la congestion est reportée sur la vidéo et la data.

![Topologie avec QoS](docs/screenshots/05-topologie-qos.png)

Un **clic sur un équipement** ouvre ses mesures et ses réglages à chaud. Ici, on agrandit le lien WAN pendant la simulation :

![Inspecteur du lien WAN](docs/screenshots/07-inspecteur.png)

On peut aussi **ajouter ou retirer des flux** (voix, vidéo, data) en direct ; le tableau sous la scène suit chaque flux.

![Ajout de flux](docs/screenshots/08-topologie-flux.png)

### 3.3 Dashboard : lire la santé du réseau

Score de santé sur 100 et verdict, qualité par classe, petit réseau 3D, 5 indicateurs avec leur évolution (latence, jitter, bande passante, pertes, MOS), courbes par classe, répartition du débit demandé / reçu et alertes en temps réel. L'**aiguille du logo** suit le score de santé.

![Dashboard en direct](docs/screenshots/06-dashboard-live.png)

### 3.4 Rapports et analyse : garder une trace et décider

Chaque session est enregistrée : on la rouvre, on la télécharge en **PDF** (rapport mis en page) ou en **CSV** (séries temporelles pour Excel).

![Rapports](docs/screenshots/11-rapports.png)

L'**analyse** détaille chaque simulation : mesures par classe avec leur statut, **origine de la latence** (attente en file, transmission, propagation), qualité des appels et **recommandations** classées.

![Analyse](docs/screenshots/09-analyse.png)

L'onglet **Sans / avec QoS** met les deux politiques côte à côte, avec les gains chiffrés et les points à retenir.

![Comparaison sans / avec QoS](docs/screenshots/10-comparaison.png)

### Connexion et thème sombre

L'accès est réservé à un compte : mot de passe haché, session de 12 h, blocage après 5 essais ratés. Toute l'interface existe aussi en thème sombre.

![Thème sombre](docs/screenshots/12-topologie-sombre.png)

---

## 4. Les 8 scénarios

| # | Scénario | Question métier | Ce qu'on observe |
|---|---|---|---|
| 1 | **Réseau normal** | Un réseau bien dimensionné tient-il ? | Lien à 29 %, tous les indicateurs au vert |
| 2 | **Congestion réseau** | Que se passe-t-il au-delà de la capacité ? | 150 % de charge : files pleines, pertes, MOS en baisse |
| 3 | **Surcharge streaming vidéo** | Combien de flux vidéo avant saturation ? | La vidéo envahit le lien et pénalise les autres flux |
| 4 | **VoIP sous stress** | Un buffer trop grand protège-t-il la voix ? | *Bufferbloat* : peu de pertes, mais latence voix au-delà de 150 ms |
| 5 | **Priorité QoS activée** | Quel est l'apport de la LLQ ? | Démonstration principale sans / avec QoS |
| 6 | **Simulation de pertes** | La QoS corrige-t-elle un lien de mauvaise qualité ? | Non : les pertes du lien touchent toutes les classes |
| 7 | **Réseau à forte latence** | Satellite, intercontinental : quel impact ? | Le délai de propagation s'ajoute à tout ; au-delà de 150 ms la voix se dégrade, même sans congestion |
| 8 | **Scénario personnalisé** | Mon propre cas | Point de départ libre, tout se règle |

---

## 5. Lire les indicateurs

| Indicateur | Ce qu'il signifie pour l'utilisateur | Seuil voix / vidéo | Seuil data |
|---|---|---|---|
| **Latence** | Délai de bouche à oreille ; au-delà, on se coupe la parole | ≤ 150 ms (ITU-T G.114) | ≤ 400 ms |
| **Jitter** | Régularité de l'arrivée des paquets ; trop de jitter rend la voix hachée | ≤ 30 ms | ≤ 100 ms |
| **Pertes** | Mots ou images perdus | ≤ 1 % | ≤ 2 % |
| **Bande passante** | Part du lien utilisée ; à 100 %, les files se remplissent | — | — |
| **MOS** | Note de qualité perçue d'un appel, de 1 à 5 (E-model ITU-T G.107) | ≥ 4 = bonne | — |
| **Score de santé** | Synthèse 0–100 pondérée : voix 40 %, vidéo 35 %, data 25 % | ≥ 80 = fluide | — |

Couleurs : **vert** = conforme, **orange** = limite, **rouge** = critique.

---

## 6. Démonstration conseillée (5 minutes)

1. **Scenario Builder** → carte **Congestion réseau** → *Démarrer en direct*. Dans la **Topologie**, les tours du routeur R1 montent et des paquets rouges tombent.
2. Dans la barre de contrôle, choisir **LLQ** : en quelques secondes la file voix se vide et l'aiguille du logo remonte.
3. **Dashboard** : latence voix, MOS, alertes. Puis *Arrêter*.
4. **Scenario Builder** → *Sans / avec QoS* : la comparaison chiffrée s'ouvre.
5. **Rapports** → télécharger le **PDF**.

---

## 7. Installation et lancement

```bash
pip install -r requirements.txt
python run.py                # ouvre http://127.0.0.1:8000
```

* Au premier lancement, le terminal demande de **choisir le mot de passe** (8 caractères minimum). Pour le changer : `python run.py --set-password`.
* Compte autorisé : `khadijabensaad4@gmail.com` (modifiable avec la variable `QOSLAB_EMAIL`).
* Sans aucune installation : `python run.py --lite` (le temps réel passe alors par REST au lieu du WebSocket).
* Windows : `start.bat` · Linux / macOS : `./start.sh`.
* Tests : `python -m unittest discover -s tests -v`.
* Documentation interactive de l'API : <http://127.0.0.1:8000/docs>.

Python ≥ 3.10. Le moteur de simulation n'a **aucune dépendance** ; FastAPI / uvicorn servent l'API et le WebSocket, ReportLab génère les PDF.

---

## 8. Sécurité

* Un seul compte autorisé ; le mot de passe est **haché** (PBKDF2-SHA256 avec sel) dans `data/auth.json`, jamais stocké en clair et ignoré par git.
* Session par cookie **HttpOnly, SameSite=Strict**, valable 12 h ; toutes les routes de l'API, le temps réel et les téléchargements exigent une session.
* Après 5 essais ratés en 5 minutes, la connexion est bloquée quelques minutes.

---

## 9. Comment ça marche (technique)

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

## 10. Architecture du code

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
├── tests/                    test_simulator.py, test_auth.py
└── docs/                     API.md, captures d'écran, vidéo de démonstration
```

Le frontend n'utilise aucune bibliothèque externe (graphiques SVG faits maison) : il fonctionne hors ligne, ce qui est pratique en salle de démonstration.

### Répartition du travail (3 membres)
* **Membre 1 — Simulation & trafic** : `backend/simulation/`, `backend/scenarios/`.
* **Membre 2 — QoS, analyse & optimisation** : `backend/qos/`, `backend/services/`, rapports.
* **Membre 3 — Frontend & expérience utilisateur** : `frontend/`.
* Contrat d'interface commun : format des scénarios (`config.py`) et des résultats (`docs/API.md`).

### Reprise du premier prototype
Les fonctions du premier prototype (`calculate_average_latency`, `calculate_jitter`, `calculate_bandwidth`, `calculate_packet_loss`, `calculate_improvement`) sont conservées dans `backend/qos/metrics.py`, mais elles sont désormais appliquées à de vrais paquets simulés et non à des valeurs aléatoires.
