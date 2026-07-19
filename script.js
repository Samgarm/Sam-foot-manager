import { initializeApp } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection,
  addDoc, query, where, orderBy, onSnapshot, serverTimestamp, getDocs, writeBatch, limit
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";

// ⚠️ Réutilise le même projet Firebase que L'Univers des Otakus, mais avec des collections
// séparées (préfixe "fm") pour ne jamais mélanger les deux jeux dans la même base.
const firebaseConfig = {
    apiKey: "AIzaSyCHw1y_HTgPvtFrn18QOR5y7mvMo53p01A",
    authDomain: "univers-des-otakus-90640.firebaseapp.com",
    projectId: "univers-des-otakus-90640",
    storageBucket: "univers-des-otakus-90640.firebasestorage.app",
    messagingSenderId: "55096557900",
    appId: "1:55096557900:web:280115592b1dc051564fe9"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const CODE_COMMUN = "MANAGER2026";
const CARACTERES_CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sans O/0 ni I/1, pour éviter les confusions
let monId = "";
let monClub = {};
let tousLesClubs = [];
let monEffectif = [];
let marcheActuel = [];
let modeJeuChoisi = "vieillissement";

async function genererCodeConnexionUnique() {
    let code;
    let existe = true;
    while (existe) {
        code = "";
        for (let i = 0; i < 6; i++) code += CARACTERES_CODE[Math.floor(Math.random() * CARACTERES_CODE.length)];
        const snap = await getDocs(query(collection(db, "fmClubs"), where("codeConnexion", "==", code)));
        existe = !snap.empty;
    }
    return code;
}

const NOMS_INFRA = {
    entrainement: "🏋️ Centre d'entraînement",
    capaciteStade: "🏟️ Capacité du stade",
    conditionsStade: "🌱 Conditions du stade",
    entreprise: "🏢 Partenariats & Sponsors",
    infirmerie: "🩺 Infirmerie",
    physio: "💪 Physiothérapie"
};

const CLUBS_LEGENDAIRES = [
    ["Real Matrid","⚪"], ["FC Barcilone","🔵"], ["Manchestir Unayted","🔴"], ["Liverpul FC","🔴"],
    ["Bayerne de Munik","🔴"], ["Parisse SG","🔵"], ["Juvantus","⚫"], ["AC Milano","🔴"],
    ["Chelsea FCC","🔵"], ["Arsenol FC","🔴"], ["Manchestir Cityy","🔵"], ["Atletico Matrid","🔴"],
    ["Borussia Dortmond","🟡"], ["Inter Milano","🔵"], ["Ajaxx Amsterdam","⚪"], ["FC Portoo","🔵"],
    ["Benficaa Lisbonne","🔴"], ["Napoly SSC","🔵"], ["Tottenam Hotspurr","⚪"], ["Sevilla FCC","⚪"]
];

function afficherClubsExistants() {
    const box = document.getElementById('listeClubsExistants');
    box.innerHTML = "";
    CLUBS_LEGENDAIRES.forEach(([nom, couleur]) => {
        box.innerHTML += `<div class="ligneJoueur"><span>${couleur} ${nom}</span><button onclick="creerClub('${nom}','${couleur}')">Choisir</button></div>`;
    });
}

// ================== Étoiles & confiance ==================
function etoiles(valeur) {
    let n = valeur >= 70 ? 5 : valeur >= 40 ? 4 : valeur >= 20 ? 3 : valeur >= 8 ? 2 : 1;
    return "⭐".repeat(n) + "☆".repeat(5 - n);
}
function confianceConseil(pos, total) {
    if (total === 0) return "Inconnue";
    if (pos <= Math.ceil(total / 3)) return "🟢 Excellente";
    if (pos <= Math.ceil(2 * total / 3)) return "🟡 Égal à la moyenne";
    return "🔴 Faible";
}

// ================== Génération des joueurs (stats + âge + potentiel) ==================
const OFFSETS_POSTE = {
    "Gardien":    { defense:15, attaque:-30, passe:-5, technique:-5, physique:5,  rythme:-5 },
    "Défenseur":  { defense:12, attaque:-15, passe:0,  technique:-3, physique:5,  rythme:0 },
    "Milieu":     { defense:-3, attaque:0,   passe:12, technique:8,  physique:0,  rythme:3 },
    "Attaquant":  { defense:-15,attaque:15,  passe:-3, technique:5,  physique:0,  rythme:8 }
};
function clamp(v) { return Math.max(20, Math.min(99, Math.round(v))); }
function genererStats(valeur, poste) {
    const base = Math.min(95, 45 + Math.sqrt(valeur) * 5);
    const off = OFFSETS_POSTE[poste] || OFFSETS_POSTE["Milieu"];
    const bruit = () => (Math.random() * 16 - 8);
    return {
        defense: clamp(base + off.defense + bruit()),
        attaque: clamp(base + off.attaque + bruit()),
        passe: clamp(base + off.passe + bruit()),
        technique: clamp(base + off.technique + bruit()),
        physique: clamp(base + off.physique + bruit()),
        rythme: clamp(base + off.rythme + bruit())
    };
}
function genererAge() {
    const roll = Math.random();
    return 17 + Math.floor(Math.pow(roll, 1.4) * 18); // skew jeune, 17-34
}
function genererPotentiel(age) {
    const r = Math.random();
    if (age <= 20) return r < 0.6 ? "Élevé" : r < 0.9 ? "Moyen" : "Faible";
    if (age <= 25) return r < 0.3 ? "Élevé" : r < 0.8 ? "Moyen" : "Faible";
    if (age <= 29) return r < 0.1 ? "Élevé" : r < 0.6 ? "Moyen" : "Faible";
    return r < 0.2 ? "Moyen" : "Faible";
}
function creerJoueurComplet(nom, poste, nationalite, valeur, ageForce) {
    const age = ageForce || genererAge();
    return {
        nom, poste, nationalite, age, valeur,
        valeurMin: Math.max(1, Math.round(valeur * 0.8)),
        valeurMax: Math.round(valeur * 1.35) || 1,
        potentiel: genererPotentiel(age),
        stats: genererStats(valeur, poste),
        proprietaire: null, blesse: false, suspendu: false, buts: 0, retraite: false
    };
}

const SUPERSTARS = [
    ["L. Miessi","Attaquant","🇦🇷",100], ["C. Renaldo","Attaquant","🇵🇹",95], ["K. Mbape","Attaquant","🇫🇷",98],
    ["E. Holand","Attaquant","🇳🇴",96], ["K. De Bruyn","Milieu","🇧🇪",80], ["Ney-Mar","Attaquant","🇧🇷",75],
    ["R. Lewandowsski","Attaquant","🇵🇱",85], ["I. Rakitiz","Milieu","🇭🇷",40], ["V. Van Dijkk","Défenseur","🇳🇱",75],
    ["T. Kroosz","Milieu","🇩🇪",50], ["L. Modritch","Milieu","🇭🇷",35], ["S. Manné","Attaquant","🇸🇳",60],
    ["M. Salahh","Attaquant","🇪🇬",70], ["H. Kanee","Attaquant","🇬🇧",90], ["P. Dybalah","Attaquant","🇦🇷",55],
    ["J. Oblack","Gardien","🇸🇮",45], ["A. Beckere","Gardien","🇧🇪",42], ["M. Ter Steg","Gardien","🇩🇪",44],
    ["Marcelinho","Défenseur","🇧🇷",38], ["S. Ramoss","Défenseur","🇪🇸",30], ["G. Chiellin","Défenseur","🇮🇹",25],
    ["N. Kantay","Milieu","🇫🇷",48], ["P. Pogbah","Milieu","🇫🇷",42], ["B. Fernandiz","Milieu","🇵🇹",65],
    ["V. Junior","Attaquant","🇧🇷",92], ["Pedry-G","Milieu","🇪🇸",78], ["J. Belingam","Milieu","🇬🇧",88],
    ["F. Valverdi","Milieu","🇺🇾",68], ["R. Araujoo","Défenseur","🇺🇾",45], ["A. Davisse","Défenseur","🇨🇦",35],
    ["Rodrigou","Milieu","🇪🇸",72], ["Casemiroh","Milieu","🇧🇷",40], ["T. Alexanderr","Défenseur","🇬🇧",65],
    ["V. De Ligtt","Défenseur","🇳🇱",38], ["D. Alabaa","Défenseur","🇦🇹",30], ["Antonyy","Attaquant","🇧🇷",42],
    ["G. Jesusz","Attaquant","🇧🇷",38], ["R. Sterlingh","Attaquant","🇬🇧",35], ["Fodenn","Milieu","🇬🇧",70],
    ["Havertzz","Milieu","🇩🇪",50], ["Wirtzz","Milieu","🇩🇪",82], ["Musialah","Attaquant","🇩🇪",68],
    ["Bellinghamm J.","Attaquant","🇬🇧",76], ["Osimhenn","Attaquant","🇳🇬",72], ["Vlahovicz","Attaquant","🇷🇸",58],
    ["Leaoo","Attaquant","🇵🇹",55], ["Theo H.","Défenseur","🇫🇷",48], ["Sakaa","Défenseur","🇬🇧",40],
    ["Saliball","Défenseur","🇬🇧",50], ["Rice-D","Milieu","🇬🇧",60], ["Enzoo F.","Milieu","🇦🇷",65]
];

function genererMondeJoueurs() {
    const prenoms = ["Kevin","Marco","Diego","Luca","Karim","Sami","Youssef","Omar","Bruno","Carlos","Ivan","Milan","Erik","Nils","Adam","Leo","Mateo","Pablo","Andrei","Boris","Kofi","Amadou","Yusuf","Hamza","Jorge","Rui","Tiago","Nuno","Felix","Jonas","Lars","Sven","Timo","Elias","Noah","Hugo","Theo","Enzo","Rayan","Nathan"];
    const noms = ["Silva","Santos","Muller","Weber","Rossi","Bianchi","Garcia","Fernandez","Novak","Kowalski","Dubois","Martin","Andersen","Nilsson","Hansen","Berg","Costa","Almeida","Popescu","Ivanov","Diallo","Toure","Traore","Keita","Nakamura","Tanaka","Kim","Park","Ozdemir","Yilmaz","Rahman","Khan","Van Dam","De Jong","Pereira","Alves","Moreau","Bernard","Lopez","Torres"];
    const nations = ["🇧🇷","🇦🇷","🇪🇸","🇮🇹","🇩🇪","🇫🇷","🇬🇧","🇵🇹","🇳🇱","🇧🇪","🇭🇷","🇷🇸","🇵🇱","🇸🇪","🇳🇴","🇩🇰","🇯🇵","🇰🇷","🇸🇳","🇳🇬","🇬🇭","🇲🇦","🇹🇷","🇺🇾","🇲🇽","🇺🇸","🇨🇦","🇦🇺","🇨🇭","🇦🇹"];
    const postesPonderes = ["Gardien","Défenseur","Défenseur","Défenseur","Milieu","Milieu","Milieu","Attaquant","Attaquant"];

    let joueurs = [];
    SUPERSTARS.forEach(s => joueurs.push(creerJoueurComplet(s[0], s[1], s[2], s[3], 22 + Math.floor(Math.random()*10))));

    let compteur = 0;
    while (joueurs.length < 1000) {
        const nom = prenoms[compteur % prenoms.length][0] + ". " + noms[Math.floor(compteur / prenoms.length) % noms.length];
        const poste = postesPonderes[Math.floor(Math.random() * postesPonderes.length)];
        const nationalite = nations[Math.floor(Math.random() * nations.length)];
        const roll = Math.random();
        let valeur;
        if (roll < 0.60) valeur = 2 + Math.floor(Math.random() * 8);
        else if (roll < 0.85) valeur = 10 + Math.floor(Math.random() * 20);
        else if (roll < 0.97) valeur = 30 + Math.floor(Math.random() * 40);
        else valeur = 70 + Math.floor(Math.random() * 30);
        joueurs.push(creerJoueurComplet(nom + "-" + compteur, poste, nationalite, valeur));
        compteur++;
    }
    return joueurs;
}

async function initialiserMondeSiBesoin(mode) {
    const etatSnap = await getDoc(doc(db, "fmMonde", "etat"));
    if (etatSnap.exists() && etatSnap.data().genere) return;

    const joueurs = genererMondeJoueurs();
    for (let lot = 0; lot < joueurs.length; lot += 450) {
        const batch = writeBatch(db);
        joueurs.slice(lot, lot + 450).forEach((j) => {
            const ref = doc(collection(db, "fmJoueurs"));
            batch.set(ref, j);
        });
        await batch.commit();
    }
    await setDoc(doc(db, "fmMonde", "etat"), { genere: true, journeeActuelle: 0, dernierCalcul: Date.now(), saison: 1, mode: mode || "vieillissement" });
}

// ================== Connexion / mode de jeu / création de club ==================
window.seConnecter = async function() {
    const code = document.getElementById('codeInput').value.trim();
    const messageEl = document.getElementById('messageConnexion');
    if (!code) { messageEl.innerText = "Entrez un code."; return; }

    if (code === CODE_COMMUN) {
        const savedId = localStorage.getItem('fm_id');
        if (savedId) {
            const snap = await getDoc(doc(db, "fmClubs", savedId));
            if (snap.exists()) { monId = savedId; monClub = snap.data(); afficherAccueil(); return; }
        }
        document.getElementById('connexion').style.display = 'none';
        const etatSnap = await getDoc(doc(db, "fmMonde", "etat"));
        if (!etatSnap.exists()) {
            document.getElementById('modeJeu').style.display = 'block';
        } else {
            modeJeuChoisi = etatSnap.data().mode || "vieillissement";
            document.getElementById('creationClub').style.display = 'block';
            afficherClubsExistants();
        }
        return;
    }
    const snap = await getDoc(doc(db, "fmClubs", code));
    if (snap.exists()) {
        monId = code; monClub = snap.data();
        localStorage.setItem('fm_id', code);
        afficherAccueil();
        return;
    }
    const rechercheCode = await getDocs(query(collection(db, "fmClubs"), where("codeConnexion", "==", code.toUpperCase())));
    if (!rechercheCode.empty) {
        const d = rechercheCode.docs[0];
        monId = d.id; monClub = d.data();
        localStorage.setItem('fm_id', d.id);
        afficherAccueil();
        return;
    }
    messageEl.innerText = "Code invalide.";
};

window.validerModeJeu = function() {
    const choix = document.querySelector('input[name="modeJeu"]:checked');
    modeJeuChoisi = choix ? choix.value : "vieillissement";
    document.getElementById('modeJeu').style.display = 'none';
    document.getElementById('creationClub').style.display = 'block';
    afficherClubsExistants();
};

window.creerClub = async function(nomExistant, couleurExistante) {
    const nomManager = document.getElementById('nomManagerInput').value.trim();
    if (!nomManager) { alert("Entre ton nom de manager d'abord."); return; }

    let nomClub, couleur;
    if (nomExistant) {
        const dejaPris = await getDocs(query(collection(db, "fmClubs"), where("nomClub", "==", nomExistant)));
        if (!dejaPris.empty) { alert("Ce club a déjà été choisi par un autre manager du groupe !"); return; }
        nomClub = nomExistant; couleur = couleurExistante;
    } else {
        nomClub = document.getElementById('nomClubInput').value.trim();
        couleur = document.getElementById('couleurClubInput').value;
        if (!nomClub) { alert("Donne un nom à ton club."); return; }
    }

    const nouvelId = "C" + Date.now();
    const codeConnexion = await genererCodeConnexionUnique();
    const data = {
        nomManager, nomClub, couleur, budget: 150, tactique: "equilibree", codeConnexion,
        points: 0, victoires: 0, nuls: 0, defaites: 0, butsPour: 0, butsContre: 0,
        infra: { entrainement: 1, capaciteStade: 1, conditionsStade: 1, entreprise: 1, infirmerie: 1, physio: 1 },
        trophees: []
    };
    await setDoc(doc(db, "fmClubs", nouvelId), data);
    await genererEffectifDepart(nouvelId);
    monId = nouvelId; monClub = data;
    localStorage.setItem('fm_id', nouvelId);
    alert(`🔑 Ton code de connexion personnel est : ${codeConnexion}\n\nNote-le bien ! Il te permet de retrouver ton club sur un autre téléphone, ou si tu perds tes données. Entre-le simplement à la place du code commun sur l'écran de connexion.`);
    afficherAccueil();
};

// Génère un effectif de départ complet (20 joueurs modestes) pour ne jamais commencer les mains vides
async function genererEffectifDepart(clubId) {
    const composition = [
        ["Gardien", 2], ["Défenseur", 6], ["Milieu", 7], ["Attaquant", 5]
    ];
    const prenoms = ["Kevin","Marco","Diego","Luca","Karim","Sami","Youssef","Omar","Bruno","Carlos","Ivan","Milan","Erik","Nils","Adam","Leo","Mateo","Pablo","Andrei","Boris"];
    const noms = ["Silva","Santos","Muller","Weber","Rossi","Bianchi","Garcia","Fernandez","Novak","Kowalski","Dubois","Martin","Andersen","Nilsson","Hansen","Berg","Costa","Almeida","Popescu","Ivanov"];
    const nations = ["🇧🇷","🇦🇷","🇪🇸","🇮🇹","🇩🇪","🇫🇷","🇬🇧","🇵🇹","🇳🇱","🇧🇪","🇭🇷","🇸🇳","🇳🇬","🇲🇦","🇹🇷"];

    const batch = writeBatch(db);
    let c = 0;
    composition.forEach(([poste, nb]) => {
        for (let i = 0; i < nb; i++) {
            const nom = prenoms[Math.floor(Math.random()*prenoms.length)][0] + ". " + noms[Math.floor(Math.random()*noms.length)] + "-" + Date.now() + c;
            const nationalite = nations[Math.floor(Math.random()*nations.length)];
            const valeur = 2 + Math.floor(Math.random() * 9); // 2-10M, joueurs modestes de club de départ
            const age = 19 + Math.floor(Math.random() * 12);
            const j = creerJoueurComplet(nom, poste, nationalite, valeur, age);
            j.proprietaire = clubId;
            batch.set(doc(collection(db, "fmJoueurs")), j);
            c++;
        }
    });
    await batch.commit();
}

async function afficherAccueil() {
    document.getElementById('connexion').style.display = 'none';
    document.getElementById('modeJeu').style.display = 'none';
    document.getElementById('creationClub').style.display = 'none';
    document.getElementById('accueil').style.display = 'block';

    await initialiserMondeSiBesoin(modeJeuChoisi);
    if (!monClub.infra) monClub.infra = { entrainement: 1, capaciteStade: 1, conditionsStade: 1, entreprise: 1, infirmerie: 1, physio: 1 };
    if (!monClub.codeConnexion) {
        monClub.codeConnexion = await genererCodeConnexionUnique();
        await updateDoc(doc(db, "fmClubs", monId), { codeConnexion: monClub.codeConnexion });
    }

    document.getElementById('nomClubAffiche').innerText = monClub.nomClub;
    document.getElementById('couleurAffiche').innerText = monClub.couleur;
    document.getElementById('nomManagerAffiche').innerText = monClub.nomManager || "?";
    document.getElementById('codeConnexionAffiche').innerText = monClub.codeConnexion;
    document.getElementById('budgetAffiche').innerText = monClub.budget;

    demarrerChat();
    demarrerEffectif();
    demarrerMarche();
    demarrerHistoriqueTransferts();
    demarrerClassement();
    demarrerInfra();
    demarrerCalendrier();
    demarrerPalmares();
    await verifierJourneeAutomatique();
}

// ================== Chat ==================
window.envoyerMessage = async function() {
    const input = document.getElementById('messageInput');
    if (!input.value.trim()) return;
    await addDoc(collection(db, "fmMessages"), { club: monClub.nomClub, texte: input.value.trim(), date: serverTimestamp() });
    input.value = "";
};
function demarrerChat() {
    onSnapshot(query(collection(db, "fmMessages"), orderBy("date")), (snap) => {
        const box = document.getElementById('chatBox'); box.innerHTML = "";
        snap.forEach(d => { const m = d.data(); box.innerHTML += `<p><b>${m.club} :</b> ${m.texte}</p>`; });
        box.scrollTop = box.scrollHeight;
    });
}

// ================== Effectif ==================
function demarrerEffectif() {
    onSnapshot(query(collection(db, "fmJoueurs"), where("proprietaire", "==", monId)), (snap) => {
        monEffectif = [];
        const box = document.getElementById('effectifBox'); box.innerHTML = "";
        snap.forEach(d => monEffectif.push({ id: d.id, ...d.data() }));
        if (monEffectif.length === 0) box.innerHTML = "<p>Aucun joueur encore — direction le marché des transferts !</p>";
        ["Gardien","Défenseur","Milieu","Attaquant"].forEach(poste => {
            monEffectif.filter(j => j.poste === poste).forEach(j => {
                const etat = j.blesse ? " 🩹" : j.suspendu ? " 🟥" : "";
                box.innerHTML += `<div class="ligneJoueur ${j.blesse?'blesse':''}"><span onclick="voirJoueur('${j.id}')">${j.nationalite} ${j.nom} (${j.poste}) — ${j.age} ans — ${etoiles(j.valeur)}${etat}</span></div>`;
            });
        });
    });
}
window.etoiles = etoiles;

window.sauvegarderTactique = async function() {
    const tactique = document.getElementById('tactiqueInput').value;
    monClub.tactique = tactique;
    await updateDoc(doc(db, "fmClubs", monId), { tactique });
    alert("Tactique enregistrée : " + tactique);
};

// ================== Marché des transferts (négociation) ==================
function demarrerMarche() {
    onSnapshot(query(collection(db, "fmJoueurs"), where("proprietaire", "==", null), limit(200)), (snap) => {
        marcheActuel = [];
        snap.forEach(d => { const j = { id: d.id, ...d.data() }; if (!j.retraite) marcheActuel.push(j); });
        afficherMarche();
    });
}
window.afficherMarche = function() {
    const filtre = document.getElementById('filtrePosteMarche').value;
    const recherche = document.getElementById('rechercheJoueur').value.toLowerCase();
    const box = document.getElementById('marcheBox'); box.innerHTML = "";
    marcheActuel
        .filter(j => !filtre || j.poste === filtre)
        .filter(j => !recherche || j.nom.toLowerCase().includes(recherche))
        .sort((a,b) => b.valeur - a.valeur)
        .slice(0, 60)
        .forEach(j => {
            box.innerHTML += `<div class="ligneJoueur"><span onclick="voirJoueur('${j.id}')">${j.nationalite} ${j.nom} (${j.poste}) — ${j.age} ans — ${etoiles(j.valeur)}<br><small>Valeur demandée : ${j.valeurMin}-${j.valeurMax}M · Potentiel : ${j.potentiel}</small></span><button onclick="negocierJoueur('${j.id}')">Négocier</button></div>`;
        });
};

window.negocierJoueur = async function(idJoueur) {
    const j = marcheActuel.find(x => x.id === idJoueur);
    if (!j) return;
    const saisie = prompt(`Le club demande entre ${j.valeurMin}M et ${j.valeurMax}M pour ${j.nom}.\nVotre offre (en M) :`, j.valeurMin);
    if (saisie === null) return;
    const offre = parseFloat(saisie);
    if (isNaN(offre)) { alert("Montant invalide."); return; }
    if (offre < j.valeurMin) { alert("❌ Offre refusée, c'est trop bas pour ce club."); return; }
    const prixFinal = Math.min(offre, j.valeurMax);
    if (prixFinal > monClub.budget) { alert("Budget insuffisant pour ce montant."); return; }

    await updateDoc(doc(db, "fmJoueurs", idJoueur), { proprietaire: monId });
    monClub.budget -= prixFinal;
    await updateDoc(doc(db, "fmClubs", monId), { budget: monClub.budget });
    document.getElementById('budgetAffiche').innerText = monClub.budget;
    await addDoc(collection(db, "fmTransferts"), { texte: `${monClub.nomClub} recrute ${j.nom} pour ${prixFinal}M 🪙 !`, date: serverTimestamp() });
    alert(`✅ Accord trouvé ! ${j.nom} rejoint ${monClub.nomClub} pour ${prixFinal}M.`);
};

window.vendreJoueur = async function(idJoueur) {
    const j = monEffectif.find(x => x.id === idJoueur);
    if (!j) return;
    const prixVente = Math.round(j.valeur * 0.7);
    if (!confirm(`Vendre ${j.nom} pour ${prixVente}M (70% de sa valeur) ?`)) return;
    await updateDoc(doc(db, "fmJoueurs", idJoueur), { proprietaire: null });
    monClub.budget += prixVente;
    await updateDoc(doc(db, "fmClubs", monId), { budget: monClub.budget });
    document.getElementById('budgetAffiche').innerText = monClub.budget;
    await addDoc(collection(db, "fmTransferts"), { texte: `${monClub.nomClub} vend ${j.nom} sur le marché libre pour ${prixVente}M.`, date: serverTimestamp() });
    fermerPanel();
};

function demarrerHistoriqueTransferts() {
    onSnapshot(query(collection(db, "fmTransferts"), orderBy("date", "desc")), (snap) => {
        const box = document.getElementById('historiqueTransferts'); box.innerHTML = "";
        let c = 0;
        snap.forEach(d => { if (c < 15) { box.innerHTML += `<p>🔁 ${d.data().texte}</p>`; c++; } });
    });
}

// ================== Infrastructures & confiance du conseil ==================
function demarrerInfra() {
    const box = document.getElementById('infraBox'); box.innerHTML = "";
    Object.keys(NOMS_INFRA).forEach(type => {
        const niveau = monClub.infra[type] || 1;
        const cout = niveau >= 5 ? null : niveau * 20;
        box.innerHTML += `<div class="ligneJoueur"><span>${NOMS_INFRA[type]}<br>${"★".repeat(niveau)}${"☆".repeat(5-niveau)}</span>${cout ? `<button onclick="ameliorerInfra('${type}')">⬆️ ${cout}M</button>` : `<span>Max</span>`}</div>`;
    });
    const revenu = (monClub.infra.capaciteStade || 1) * 4 + (monClub.infra.entreprise || 1) * 2;
    document.getElementById('infosStade').innerText = `Revenu estimé par match : ${revenu}M 🪙`;
}
window.ameliorerInfra = async function(type) {
    const niveau = monClub.infra[type] || 1;
    if (niveau >= 5) { alert("Niveau maximum atteint !"); return; }
    const cout = niveau * 20;
    if (monClub.budget < cout) { alert(`Il faut ${cout}M pour améliorer ce secteur.`); return; }
    monClub.budget -= cout;
    monClub.infra[type] = niveau + 1;
    await updateDoc(doc(db, "fmClubs", monId), { budget: monClub.budget, infra: monClub.infra });
    document.getElementById('budgetAffiche').innerText = monClub.budget;
    demarrerInfra();
    alert(NOMS_INFRA[type] + " amélioré au niveau " + monClub.infra[type] + " !");
};

// ================== Classement ==================
function demarrerClassement() {
    onSnapshot(collection(db, "fmClubs"), (snap) => {
        tousLesClubs = [];
        snap.forEach(d => tousLesClubs.push({ id: d.id, ...d.data() }));
        const box = document.getElementById('classementBox'); box.innerHTML = "";
        tousLesClubs.sort((a,b) => b.points - a.points || (b.butsPour-b.butsContre) - (a.butsPour-a.butsContre));
        tousLesClubs.forEach((c, i) => {
            box.innerHTML += `<div class="rangLigne"><span>#${i+1} ${c.couleur} ${c.nomClub}</span><span>${c.points} pts (${c.victoires}V ${c.nuls}N ${c.defaites}D)</span></div>`;
        });
        const posMoi = tousLesClubs.findIndex(c => c.id === monId) + 1;
        const confBox = document.getElementById('confianceConseil');
        if (confBox && posMoi > 0) confBox.innerText = `Confiance du conseil : ${confianceConseil(posMoi, tousLesClubs.length)}`;
    });
}

// ================== Calendrier & simulation automatique ==================
function demarrerCalendrier() {
    onSnapshot(query(collection(db, "fmCalendrier"), where("joue", "==", false)), (snap) => {
        const box = document.getElementById('calendrierBox'); box.innerHTML = "";
        snap.forEach(d => {
            const m = d.data();
            if (m.clubA !== monId && m.clubB !== monId) return;
            box.innerHTML += `<p>📅 Journée ${m.journee} : ${m.nomA} vs ${m.nomB}</p>`;
        });
    });
}

function demarrerPalmares() {
    onSnapshot(collection(db, "fmSaisons"), (snap) => {
        const box = document.getElementById('palmaresBox'); box.innerHTML = "";
        let c = 0;
        snap.forEach(d => { if (c < 10) { box.innerHTML += `<p>🏆 Saison ${d.data().saison} : ${d.data().champion} champion !</p>`; c++; } });
        if (c === 0) box.innerHTML = "<p>Aucune saison terminée pour l'instant.</p>";
    });
}

function forceClub(club, effectifClub) {
    if (effectifClub.length === 0) return 20;
    const somme = effectifClub.reduce((s,j) => {
        const moyenneStats = j.stats ? Object.values(j.stats).reduce((a,b)=>a+b,0) / 6 : j.valeur;
        const malus = j.blesse || j.suspendu ? 0.3 : 1;
        return s + moyenneStats * malus;
    }, 0);
    const modifTactique = club.tactique === "offensive" ? 1.15 : club.tactique === "defensive" ? 0.9 : 1;
    const modifEntrainement = 1 + ((club.infra?.entrainement || 1) - 1) * 0.03;
    return somme * modifTactique * modifEntrainement;
}

async function simulerMatch(clubA, clubB, effA, effB) {
    const fA = forceClub(clubA, effA) * (0.8 + Math.random()*0.4);
    const fB = forceClub(clubB, effB) * (0.8 + Math.random()*0.4);
    const totalForce = fA + fB;
    const butsA = Math.max(0, Math.round((fA/totalForce) * 4 + (Math.random()*2 - 1)));
    const butsB = Math.max(0, Math.round((fB/totalForce) * 4 + (Math.random()*2 - 1)));

    const buteurs = [];
    const attaquantsA = effA.filter(j => j.poste === "Attaquant" && !j.blesse && !j.suspendu);
    for (let i = 0; i < butsA; i++) if (attaquantsA.length) buteurs.push(attaquantsA[Math.floor(Math.random()*attaquantsA.length)]);
    const attaquantsB = effB.filter(j => j.poste === "Attaquant" && !j.blesse && !j.suspendu);
    for (let i = 0; i < butsB; i++) if (attaquantsB.length) buteurs.push(attaquantsB[Math.floor(Math.random()*attaquantsB.length)]);
    for (const b of buteurs) await updateDoc(doc(db, "fmJoueurs", b.id), { buts: (b.buts||0) + 1 });

    // blessures/cartons, atténués par infirmerie/physio
    for (const [eff, club] of [[effA, clubA], [effB, clubB]]) {
        const reduction = 1 - (((club.infra?.infirmerie || 1) + (club.infra?.physio || 1)) * 0.015);
        if (Math.random() < 0.12 * Math.max(0.5, reduction) && eff.length) {
            const victime = eff[Math.floor(Math.random()*eff.length)];
            const type = Math.random() < 0.5 ? "blesse" : "suspendu";
            await updateDoc(doc(db, "fmJoueurs", victime.id), { [type]: true });
        }
    }

    const revenuA = (clubA.infra?.capaciteStade || 1) * 4 + (clubA.infra?.entreprise || 1) * 2;
    const revenuB = Math.round(((clubB.infra?.capaciteStade || 1) * 4 + (clubB.infra?.entreprise || 1) * 2) * 0.4);

    let updateA = { budget: clubA.budget + revenuA, butsPour: clubA.butsPour + butsA, butsContre: clubA.butsContre + butsB };
    let updateB = { budget: clubB.budget + revenuB, butsPour: clubB.butsPour + butsB, butsContre: clubB.butsContre + butsA };
    if (butsA > butsB) { updateA.points = clubA.points + 3; updateA.victoires = clubA.victoires + 1; updateB.defaites = clubB.defaites + 1; }
    else if (butsB > butsA) { updateB.points = clubB.points + 3; updateB.victoires = clubB.victoires + 1; updateA.defaites = clubA.defaites + 1; }
    else { updateA.points = clubA.points + 1; updateB.points = clubB.points + 1; updateA.nuls = clubA.nuls + 1; updateB.nuls = clubB.nuls + 1; }

    await updateDoc(doc(db, "fmClubs", clubA.id), updateA);
    await updateDoc(doc(db, "fmClubs", clubB.id), updateB);
    await addDoc(collection(db, "fmTransferts"), { texte: `⚽ RÉSULTAT : ${clubA.nomClub} ${butsA} - ${butsB} ${clubB.nomClub}`, date: serverTimestamp() });
}

async function verifierJourneeAutomatique() {
    const etatSnap = await getDoc(doc(db, "fmMonde", "etat"));
    const etat = etatSnap.data();
    const heuresEcoulees = (Date.now() - (etat.dernierCalcul || Date.now())) / 3600000;
    if (heuresEcoulees < 24) return;

    const clubsSnap = await getDocs(collection(db, "fmClubs"));
    let clubs = []; clubsSnap.forEach(d => clubs.push({ id: d.id, ...d.data() }));
    if (clubs.length < 2) { await updateDoc(doc(db, "fmMonde", "etat"), { dernierCalcul: Date.now() }); return; }

    clubs = clubs.sort(() => 0.5 - Math.random());
    for (let i = 0; i < clubs.length - 1; i += 2) {
        const clubA = clubs[i], clubB = clubs[i+1];
        const effASnap = await getDocs(query(collection(db, "fmJoueurs"), where("proprietaire", "==", clubA.id)));
        const effBSnap = await getDocs(query(collection(db, "fmJoueurs"), where("proprietaire", "==", clubB.id)));
        let effA = []; effASnap.forEach(d => effA.push({ id: d.id, ...d.data() }));
        let effB = []; effBSnap.forEach(d => effB.push({ id: d.id, ...d.data() }));
        await simulerMatch(clubA, clubB, effA, effB);
    }

    const nouvelleJournee = (etat.journeeActuelle || 0) + 1;
    await updateDoc(doc(db, "fmMonde", "etat"), { journeeActuelle: nouvelleJournee, dernierCalcul: Date.now() });

    if (nouvelleJournee % 10 === 0) await cloturerSaison(etat.mode || "vieillissement");

    document.getElementById('evenementAleatoire').innerText = `📅 Journée ${nouvelleJournee} jouée ! Consultez les actualités.`;
    demarrerActualites();
}

async function appliquerVieillissement() {
    const snap = await getDocs(collection(db, "fmJoueurs"));
    let joueurs = []; snap.forEach(d => joueurs.push({ id: d.id, ...d.data() }));
    const actifs = joueurs.filter(j => !j.retraite);
    const retraites = [];

    for (let lot = 0; lot < actifs.length; lot += 400) {
        const batch = writeBatch(db);
        actifs.slice(lot, lot + 400).forEach(j => {
            const nouvelAge = (j.age || 25) + 1;
            let partRetraite = false;
            if (nouvelAge >= 32) {
                const chance = Math.min(0.9, (nouvelAge - 31) * 0.15);
                if (Math.random() < chance) partRetraite = true;
            }
            if (partRetraite) {
                retraites.push(j);
                batch.update(doc(db, "fmJoueurs", j.id), { retraite: true, proprietaire: null, age: nouvelAge });
            } else {
                batch.update(doc(db, "fmJoueurs", j.id), { age: nouvelAge });
            }
        });
        await batch.commit();
    }

    // remplace chaque retraité par un jeune espoir pour garder un vivier riche
    if (retraites.length) {
        const remplacants = retraites.map(j => {
            const roll = Math.random();
            let valeur = roll < 0.7 ? 2 + Math.floor(Math.random()*8) : roll < 0.93 ? 10 + Math.floor(Math.random()*20) : 30 + Math.floor(Math.random()*30);
            return creerJoueurComplet(j.nom.split("-")[0] + "-" + Date.now() + Math.floor(Math.random()*1000), j.poste, j.nationalite, valeur, 17 + Math.floor(Math.random()*4));
        });
        for (let lot = 0; lot < remplacants.length; lot += 400) {
            const batch = writeBatch(db);
            remplacants.slice(lot, lot + 400).forEach(j => batch.set(doc(collection(db, "fmJoueurs")), j));
            await batch.commit();
        }
        await addDoc(collection(db, "fmTransferts"), { texte: `🎂 Fin de saison : ${retraites.length} joueur(s) prennent leur retraite, de nouveaux talents arrivent !`, date: serverTimestamp() });
    }
}

async function cloturerSaison(mode) {
    const clubsSnap = await getDocs(collection(db, "fmClubs"));
    let clubs = []; clubsSnap.forEach(d => clubs.push({ id: d.id, ...d.data() }));
    clubs.sort((a,b) => b.points - a.points || (b.butsPour-b.butsContre) - (a.butsPour-a.butsContre));
    if (clubs.length === 0) return;

    const recompenses = [50, 25, 10];
    for (let i = 0; i < Math.min(3, clubs.length); i++) {
        await updateDoc(doc(db, "fmClubs", clubs[i].id), { budget: clubs[i].budget + recompenses[i], trophees: [...(clubs[i].trophees||[]), i === 0 ? "🏆 Champion" : i === 1 ? "🥈 2e place" : "🥉 3e place"] });
    }

    const meilleurButeurSnap = await getDocs(query(collection(db, "fmJoueurs"), orderBy("buts", "desc"), limit(1)));
    let meilleurButeur = null;
    meilleurButeurSnap.forEach(d => meilleurButeur = { id: d.id, ...d.data() });
    if (meilleurButeur && meilleurButeur.proprietaire) {
        const cSnap = await getDoc(doc(db, "fmClubs", meilleurButeur.proprietaire));
        if (cSnap.exists()) await updateDoc(doc(db, "fmClubs", meilleurButeur.proprietaire), { budget: cSnap.data().budget + 10 });
    }

    await addDoc(collection(db, "fmSaisons"), { saison: (await getDoc(doc(db,"fmMonde","etat"))).data().saison || 1, champion: clubs[0].nomClub, date: serverTimestamp() });

    for (const c of clubs) await updateDoc(doc(db, "fmClubs", c.id), { points: 0, victoires: 0, nuls: 0, defaites: 0, butsPour: 0, butsContre: 0 });
    const etatRef = doc(db, "fmMonde", "etat");
    const etatSnap = await getDoc(etatRef);
    await updateDoc(etatRef, { saison: (etatSnap.data().saison || 1) + 1 });

    if (mode && mode !== "classique") await appliquerVieillissement();
}

function demarrerActualites() {
    onSnapshot(query(collection(db, "fmTransferts"), orderBy("date", "desc")), (snap) => {
        const box = document.getElementById('actualitesBox'); box.innerHTML = "";
        let c = 0;
        snap.forEach(d => { if (c < 10 && (d.data().texte.includes("RÉSULTAT") || d.data().texte.includes("retraite"))) { box.innerHTML += `<p>${d.data().texte}</p>`; c++; } });
    });
}

// ================== Panel joueur (stats complètes) ==================
window.voirJoueur = function(idJoueur) {
    const j = monEffectif.find(x => x.id === idJoueur) || marcheActuel.find(x => x.id === idJoueur);
    if (!j) return;
    document.getElementById('panelNomJoueur').innerText = `${j.nationalite} ${j.nom}`;
    const s = j.stats || {};
    document.getElementById('panelInfosJoueur').innerHTML = `
        Poste : ${j.poste} · Âge : ${j.age} ans<br>
        Note : ${etoiles(j.valeur)}<br>
        Potentiel de développement : <b>${j.potentiel}</b><br>
        Valeur demandée : ${j.valeurMin}-${j.valeurMax}M 🪙<br>
        Buts cette saison : ${j.buts||0}<br>
        ${j.blesse ? "🩹 Blessé " : ""}${j.suspendu ? "🟥 Suspendu" : ""}
        <div class="statGrid">
            <span>DÉFENSE <b>${s.defense??"-"}</b></span><span>PASSE <b>${s.passe??"-"}</b></span>
            <span>ATTAQUE <b>${s.attaque??"-"}</b></span><span>TECHNIQUE <b>${s.technique??"-"}</b></span>
            <span>PHYSIQUE <b>${s.physique??"-"}</b></span><span>RYTHME <b>${s.rythme??"-"}</b></span>
        </div>`;
    const actions = document.getElementById('panelActionsJoueur');
    actions.innerHTML = j.proprietaire === monId ? `<button onclick="vendreJoueur('${j.id}')">Vendre (70% valeur)</button>` : "";
    document.getElementById('panelJoueur').style.display = 'block';
};
window.fermerPanel = function() { document.getElementById('panelJoueur').style.display = 'none'; };
window.seDeconnecter = function() { localStorage.removeItem('fm_id'); location.reload(); };

const savedId = localStorage.getItem('fm_id');
if (savedId) {
    document.getElementById('codeInput').value = CODE_COMMUN;
    seConnecter();
}
demarrerActualites();
