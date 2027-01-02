// Package config lit et écrit la configuration de DRCTouch dans son dossier
// de données (%APPDATA%\DRCTouch sous Windows) : réglages, boutons, pages.
package config

import (
	"crypto/sha256"
	"embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"sync"

	"drctouch/internal/actions"
	"drctouch/internal/audio"
	"drctouch/internal/secret"
)

//go:embed defaults/*.json
var defaults embed.FS

// Settings est le contenu de config.json.
type Settings struct {
	GameAddress string `json:"game_address"`
	// Channel est le canal du jeu dont on lit la phrase secrète et USER.cfg.
	// LIVE par défaut depuis le passage de Star Citizen 5.0 en LIVE.
	Channel string `json:"channel"`
	// StarCitizenDir est le dossier d'installation ; vide = détection.
	StarCitizenDir string `json:"star_citizen_dir,omitempty"`
	HTTPSPort      int    `json:"https_port"`
	SetupPort      int    `json:"setup_port"`
	IntervalMs     int    `json:"interval_ms"`
	// RequireForeground : les touches ne partent que si le jeu est au premier plan.
	RequireForeground bool `json:"require_foreground"`
	// AudioPriority liste les applications mises en premier dans l'onglet
	// Son, dans cet ordre : noms des exe, sans « .exe », casse indifférente.
	// Par défaut : Star Citizen, Discord puis les navigateurs
	// (audio.DefaultPriority).
	AudioPriority []string `json:"audio_priority"`
	// PassphraseSealed est la phrase secrète saisie à la main, chiffrée (DPAPI).
	PassphraseSealed string `json:"passphrase_sealed,omitempty"`
	// Version est la version du format de config.json (voir migrate).
	Version int `json:"version"`
}

// ConfigVersion est la version actuelle du format de config.json.
//
//	0 : avant la 5.0 en LIVE (le canal pouvait être PTU, EPTU, TECH-PREVIEW)
//	1 : Star Citizen 5.0 est en LIVE, le canal repasse une fois sur LIVE
const ConfigVersion = 1

// Defaults renvoie les réglages par défaut.
func Defaults() Settings {
	return Settings{
		GameAddress:       "127.0.0.1:2942",
		Channel:           "LIVE",
		HTTPSPort:         8443,
		SetupPort:         8080,
		IntervalMs:        100,
		RequireForeground: true,
		AudioPriority:     append([]string(nil), audio.DefaultPriority...),
		Version:           ConfigVersion,
	}
}

// migrate met à jour des réglages écrits par une version précédente. Elle
// renvoie vrai si quelque chose a changé (config.json est alors réécrit).
//
// Version 1 : la 5.0, d'abord testée sur le PTU, est passée en LIVE. Un
// joueur qui avait choisi PTU (ou EPTU, TECH-PREVIEW) pour l'essayer est
// remis sur LIVE, une seule fois : s'il rechoisit un autre canal ensuite,
// ce choix est gardé.
func migrate(st *Settings) bool {
	if st.Version >= ConfigVersion {
		return false
	}
	if st.Version < 1 {
		st.Channel = "LIVE"
	}
	st.Version = ConfigVersion
	return true
}

// Layout est le contenu de layout.json : les pages et leurs widgets. Le
// serveur ne l'interprète pas, il le transmet tel quel à la page web.
type Layout = json.RawMessage

// Store donne accès aux fichiers du dossier de données.
type Store struct {
	Dir string
	box secret.Box

	mu       sync.Mutex
	settings Settings
}

// DefaultDir renvoie %APPDATA%\DRCTouch (ou ~/.config/DRCTouch). Le dossier
// de l'ancien nom (GroTouch) est repris s'il existe encore.
func DefaultDir() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return migrateOldDir(base)
}

// migrateOldDir renomme base\GroTouch en base\DRCTouch quand seul l'ancien
// existe, pour garder réglages, appareils appairés et autorité de
// certification. Si le renommage échoue (fichier ouvert par l'ancien exe),
// l'ancien dossier est utilisé tel quel plutôt que de repartir de zéro.
func migrateOldDir(base string) (string, error) {
	dir := filepath.Join(base, "DRCTouch")
	old := filepath.Join(base, "GroTouch")
	if _, err := os.Stat(dir); err == nil {
		return dir, nil
	}
	if fi, err := os.Stat(old); err != nil || !fi.IsDir() {
		return dir, nil
	}
	if err := os.Rename(old, dir); err != nil {
		return old, nil
	}
	if _, err := os.Stat(filepath.Join(dir, "grotouch.log")); err == nil {
		_ = os.Rename(filepath.Join(dir, "grotouch.log"), filepath.Join(dir, "drctouch.log"))
	}
	return dir, nil
}

// Open prépare le dossier et y copie les fichiers par défaut manquants.
func Open(dir string, box secret.Box) (*Store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	s := &Store{Dir: dir, box: box, settings: Defaults()}
	for _, name := range []string{"actions.json", "layout.json", "deck.json"} {
		if err := installDefault(dir, name); err != nil {
			return nil, err
		}
	}
	p := filepath.Join(dir, "config.json")
	b, err := os.ReadFile(p)
	switch {
	case errors.Is(err, os.ErrNotExist):
		if err := s.save(); err != nil {
			return nil, err
		}
	case err != nil:
		return nil, err
	default:
		// Un ancien fichier sans "version" est en version 0.
		s.settings.Version = 0
		if err := json.Unmarshal(b, &s.settings); err != nil {
			return nil, fmt.Errorf("config.json illisible : %w", err)
		}
		if migrate(&s.settings) {
			if err := s.save(); err != nil {
				return nil, err
			}
		}
	}
	return s, nil
}

// previousDefaults liste les empreintes SHA-256 des versions précédentes des
// fichiers par défaut. Un fichier identique à l'une d'elles n'a pas été
// modifié par le joueur : il est remplacé par la nouvelle version.
var previousDefaults = map[string][]string{
	"actions.json": {
		"2ac52bf9dad224efeeaf8f6d461d2a90e7ab6c73bb5b6bbbce3db44f1bc8c7f2", // 0.1
		"601c98a1eba5a652b34d12e8f003b57a7d9c85aa25755bd7d770ee90ed0ca337", // 0.2 à 0.4
		"67ded5cff7de099cdfa3156cbc7ca1f707c1a0afc4185438308d988591f96f9e", // 0.5 à 0.8
		"732ad430dbe5d77b26e4bc656c3112764bf77935ae77465f82deb196a72b3c94", // 0.9.0
		"f701d37fc7b425b16765baaf8618f053b41b4de85ab9e3338370bb48d75aa250", // 0.10.0 à 0.12.0, puis develop jusqu'à 761b2c3 (avant game_action)
		"7145085fbb56ff180da46a08cbf9ba2cac77a0a6a9086d9a54ac33845309f60d", // develop (boutons ON et OFF un par un)
		"0534050cb56d17e1839c3172d2168ef38d6aec29a7858568ae4fe4a9b92f2713", // develop 6a51633 à faea7c1 (Sortie d'urgence à appui long)
		"7368497812a12b75b06bd9438b0111928d5d8c6cc3efa4e873be39d26133bfd4", // develop 6acb1f4 (raccourci Alt droit + K)
		"9e803ffebc581fffe32da9588cbafb531af19c0f39d45a7c6aa13d615991f179", // develop 38b2169 (Précision sous le nom ESP)
		"fcd75f5e52c864a914e855b7449cca86838fc4c3f442da085677041acae1fcb6", // develop 2b34994 (avant Boost)
		"3db0229f3acfac4dd39eb137c34f7b9e10a49e0ec04cb1cd90e89aedfe2a3560", // develop 192974c à 5d21774 (avant les boucliers par face)
		"38c4c219a37d42b57a44d4e05fdd7cc2092f9c3352e09017bc53928fe580f431", // jusqu'à 0.18.0 (avant les boutons des missiles)
		"57d8cc021571871b64fddcb7445024c1e48349b7a0922d61c3263a30b22015ab", // develop fa2f6cc à 07c24c1 (type de missile au clic droit)
		"1f5d2b30848dbb4cfcde58bd3369fc03d33287fe8d674d2c78a5ed87c6133a12", // develop 36b58db (avant le bouton pour quitter une tourelle)
		"3b1b5e2f9c9aae63865e910f6c0c9f4fd97797324b76859f971cd800f98d9782", // develop d410a43 (avant le bouton qui force le casque)
	},
	"layout.json": {
		"d6c20fa678f79c240a700850712989adc86848c2ce386af40badb069109b2f31", // 0.1
		"de61909a892001bc23468e7a4ba8fd9b302a55a7666f785f3478fd6d5718a5eb", // 0.2 à 0.4
		"c04af6ed32dc5513acd788a8ace887f6622d1593a8cc2efdb7e497ff503b762b", // 0.5
		"db7e9d3f8fb9aa1a5b89dea5412c2c3b20e249b5557d273cbb3513bf7c2f1b8b", // 0.5.5 à 0.5.12
		"dec8e1c5b94850fca877d05ab6656d2321bcb1d04571f67195900d13744069ba", // 0.6.0
		"5265ca581ee06377c847a0908b7f40770560157a97bdf1502ccef8a3b7bd09eb", // 0.6.1 à 0.8
		"2585164f70497ddf4621230c2154b9fc1615042755255c150a6b4ccdd28a8f54", // 0.9.0
		"7d0a67df127715bbd0b47301091cba0d072c46056b75407f9385a7f76f94bcbb", // 0.10.0 et 0.10.1
		"a7b23164e24e69c3c07336c7f5e4363f9d11b431f14a4c5e35ca280f5fd054da", // 0.11.0
		"fde57731b05562cefa6cb77d57a67e249ae6a8fb515ae6c96f731e704d8b0d66", // develop (avant 0.12.0)
		"ada05872ce74dc0675d64ec6b83e775afeeec7210b521760ac96425a7035d629", // develop d66c0ba
		"cb69609a31995950f7fe71e71e4e60bbd9071f7e78dd013a35e8d681233eaa80", // 0.12.0
		"b1ef887c30d89be4500c8d875582f3b6026dcefd1edff70f296eea90ffe6f4d3", // develop (après 0.12.0)
		"3af8fe4e2ea5a083ff350b878ac62c6bdbce3efdfef16e3af4c5e2170a032fd9", // feature/personnage (lampe dans Interface)
		"98d16e8b8881b51a1159237dc321c06e82cfdaadc1295bc233c76f0d7a4e7974", // feature/onglet-energie (zones Allumage, Quantique et radar)
		"8b13f073c4768044d952937a29f3f71afa809b7db70d42fba1a7d61382849581", // feature/personnage (zone Communication)
		"e6936f148240b99d12aac58b3b86def5fde1b0d8e72a2d207b56c70ce7fda518", // feature/personnage (Position et Communication empilées)
		"2a671b89671f47720c8936241926396185e262db8c4f8bde8da51d06a9712d45", // develop 1f7bbf9 (page Énergie)
		"c3c34cb7eb5282c89e354d5a12b38a0ff04412f1dedf260a2949864dfce867f6", // 0.13.0 et develop b8c550d
		"da200dfd95441b25b1e19f87411fc9b7446f1cc6066215d16e391056b60bc3fb", // develop 524f4ac (Instruments de vol)
		"9388dd7a1f116b7c43dd54b7d1e7d5cd47bbdd7b00123e0ce9382211d02ccff0", // 0.14.0 à 0.17.0 et feature/spooner (avant la page MFD)
		"646051c3bbaea7d44b87d279ab820213fa60a059c58e2d9ef752b74f8025d5c6", // feature/spooner-2 (première page MFD)
		"ddbba3a00375cffc36c4628e1152d16b4dadd8c0f9ffd237adba0edde32043ba", // feature/spooner-2 (page MFD disposée comme dans le jeu)
		"1d065f876eb0b2dc5b9e25b8d82348d1f4ec0806354d4bf509459cde94497ac6", // feature/spooner-2 (écran Vol, contre-mesures)
		"8bff40d0313a69b0acc2b72d51f87522d76b4cbe067cb3d2c8c6751d28c794fb", // feature/auxhud 1a19cdb (première page Cockpit, avant la page MFD)
		"fcf760307a827994b69971ce6cdd52c2d17dade4ddaf0682c71ab226a21509e0", // develop a407786 (écran Quantique de la page MFD)
		"9e04758d768fdf64bf842c3c82ac1c58e5b135391024073742057ec119074651", // 40567b5 et develop 167b457 (avant l'onglet Cockpit)
		"de34398ece18ca22001bf1a2f42897ef915cfea547bfbb4a1ba83586df2faddf", // develop 9e20dea (pages Cockpit et MFD, et pages d'avant le Deck jamais montrées)
		"122799f86d7eda4ad153bc800a1909f2d6f069a7eb2a5844a7780a7ed0b168a0", // develop 817b95a à 063a50a (mesures de Diagnostic en cartes séparées)
		"52974a61db1a0a9c7c4b2f43cbf96ce89c2411e8525661c2ce3625ab644fda05", // develop f147bec à 1b0cab5 (Verrous sur Vaisseau)
		"088e953a442188552c92aa774a98232825e867dac2a3c305b3b3a4d9ea0b7660", // develop 8886962 (pages Personnage et Vaisseau, performances sur Diagnostic)
	},
	// deck.json : profils importés de StarDeck (feature/starDeck-import).
	"deck.json": {
		"908d041fa70a6e9eea334237ad7ebc32c6230585e88bb7de96036d95a58cdfdb", // feature/starDeck-import f3bcbe7 (libellés en anglais)
		"4ce5218400f05b4a6c7f7a7d24ddf376ffd02d87dab2f3929a2f7cd9c6f690d5", // develop 1dc8416 (libellés en français, avant les libellés raccourcis)
		"aab90a169bf71fb2bf5aacabf81c5c97ef1006780490b0edc7625751a0ae473a", // version installée par une construction intermédiaire (libellés raccourcis, vitesse en km/h), jamais commitée
		"cd6b829acb2649d9da58e3c890dddd190299edd17ba8e07807e097d3bc86797d", // develop f8aa811 (dernier sous le nom GroTouch)
		"4eeaee519d6e5852a9388b31352b296a29060b2c6f1f93a5ae87e7c7b9a09e7b", // develop e031b00 (DRCTouch, avant les icônes de CIG)
		"cd1108875bf135bf31d52e5964f2a754294a4be6000a668c9cbc784746ce9089", // develop c50dd37 à feature/mfd-quantique 71645d6 (touches de page en double avec les onglets)
		"f3b09acc45aaee01cbf2d3a13577e4c570f8e887191cab2e6b541fca0deee5ff", // feature/mfd-quantique b35997a (touches ARMES et IFCS encore là)
		"a4e4af8e38e93775d3c55eae79dce2f0479ef7add763870747c9f7ad41166e2d", // feature/mfd-quantique 2c2e790 (page ARMES à part)
		"09a99f323b407bb2a46228be769691af85bc00224f41b71a4e4498c6b700df6b", // feature/mfd-quantique 48bc61f (page IFCS à part, bandes tactiles sur BORD)
		"4f16ebe6caa16558866fb4334b2b3a3f99ea6301b4973a37e36e419f839c19ea", // feature/mfd-quantique 469e34a (modèle « Tablette » encore nommé Stream Deck + XL)
		"fed797d9711e38eca1fb15efe824baeb9dc211a2d0b488d90b0d61ccb811fbd4", // feature/mfd-quantique cfc382f (modèle « Tablette » sous l'identifiant plus-xl)
		"9aa56211a96d8926345e3d8ae75f87cc9adb7b6ae4fe32c2cb4a9a5c0bbfb69c", // feature/mfd-quantique c659d68 (modèles XL, MK.2 et Galleon encore là)
		"733d69d174dda3ac7b02d4618faef899fa39854d00ff7a0d1f63883e7eed78f9", // feature/mfd-quantique d39f158 (Mobile encore en 5×3)
		"db795868d1232f686e89c7e01cba9a4659011b0ef88961231b92f4d779a4f92c", // feature/mfd-quantique 38663b7 (modèles Stream Deck +, Virtual, Mini et Neo encore là)
		"81b90f8b0eb8781a3a052a64e96663628284729bfa14071a25c937652a17bbd3", // feature/mfd-quantique d72a175 à 9bed121 (bandes MISSION, et VAISSEAU sur PILOTE)
		"49899ea8b72f23b156712d4bb0aa73f41e08f6eca23efedd9c90f420bea16411", // feature/mfd-quantique b7353ea (bandes VAISSEAU sur MINAGE, RÉCUP et SCAN)
		"77a647698105aea0b1423b51fe32318af53ab0d84fe0417e37d3e40900aed2ca", // feature/mfd-quantique 377480f à c3dc01a (bandes JEU sur À PIED et SOCIAL)
		"fd2a0f0ce76a326b92ccb823d69bb730497f1202e6bc826bfb5a7967dcb4b72a", // feature/mfd-quantique 30bfe39 (bandes NAVIGATION)
		"bd174438dd5bf9f74c84b52a075fef23d86893fe6fc5750183f17f88621af54f", // feature/mfd-quantique fde5248 à b3bb174 (bandes PILOTE)
		"1d9884dd1100d44abd3c20d7de878a69ac35e2b7732cd3fd686a544883fe451c", // feature/mfd-quantique c57c040 (CRIMESTAT, MISSION, DÉPLAC, RÔLE et UEC sur À PIED)
		"1784dd997a2fd25c1ee408eebc7f00d217a8306b8848e7907af0692d55249ee7", // feature/mfd-quantique 320ecc8 (page SOCIAL à part)
		"53d15c0c9409b2e1f558a4da85f8db44f029b381bc65e6fdfcc717206151f3ee", // feature/mfd-quantique 0f23104 (PING sans appui long)
		"8d7afb0313451595f3d4f9ac1f8abe075552f920741d960ac56f607d82189c4b", // feature/mfd-quantique a9a0fff (deux bandes INSTRUMENTS)
		"ba1702f5f353408013e90c9dc7d26dfd885a6adec19d67a012eaebe4674fef14", // develop 7bd7190 (pages MINAGE, RÉCUP et SCAN à part)
		"bffa82ce0969c06454ee8fd6c2c5a024a8ce7bf94cd904a2b6a32e0e15a17389", // develop 7170ddc (un voyant par touche sur PILOTE)
		"2e10f8254ea0d6017664307ad87a6ae072c9dafa7ffddb92941bbb3adae27a2d", // develop b556e88 (G-SAFE sur PILOTE, ÉJECTION sur BORD)
		"cb06b928fb0070e1fe29199b0408283adf92dcbfdd7efda973c7aab482f6d2a0", // develop 490e2fb (LIM VIT sur PILOTE)
		"945f9c254d8a078f7c4c88561c8e561cbb48d888d83ee1dad9052204e2f29a96", // develop, limiteur sur VITESSE (DÉCOUPLÉ sur PILOTE ; TRAIN, VTOL, TRANSFO et AMPL LUM sur BORD)
		"9726ec8781f11ed22abadfb5e5d261a0f826f826a4d98ea82e664285bf46ac28", // develop 981a1f7 (G-MÈTRE sur BORD, en 8×6)
		"841fef13080c9ac534f8ecd0cd34c6119fd27a75966d079f4e95015c62b747df", // develop, BORD en 8×5 (CARDANS sur PILOTE)
		"a95bba40af6b7622f2085057f9fe8e190e7b8914f72c434a5c0dc9ecab77052d", // develop f63fb7e (MODE OP, PROX ATT, ATMO et FEUX sur BORD)
		"5dcad44f328037dc5532ff1dd830054bb5b93bf54a49ae6ad18f1f77b61835da", // develop be2eed5 (touche JEU sur chaque page)
		"8cbc78877f1b8b1a2c8211f522198bfea50be68833c09a211ba7f00e2616fd69", // develop, JEU dans le bandeau du bas (boucliers, coque et carburants séparés)
		"86dc6f214d2da1b4c238c41e8cacb3df5e97a4ab43c57bd2d247d8698f7fbccd", // develop 8a1c3d7 (jauges d'À PIED séparées)
		"b085fd2a9791833bc6bab64839a6d96d64372bce2ede383191c3fd4283a69b07", // develop e3e82f9 à faea7c1 (SORTIE URG à appui long)
		"f61841b77d1a0f480c3f70346d9069e8a323dafe28ee26dc144ed85c05a0c873", // develop 1b0cab5 (touche VERROUS)
		"0651066c7b11a8aa5256eb5a381df316ae35644d0618acbf89b0eb8b089f416e", // develop 808e958 (PORTES sans appui long)
		"45b9561e24e6098398bfa4df81a3695a4b7a3132d89dd8f30d859b838c0a6a7c", // develop cbffe19 (PORTS sous le nom SAS VERR)
		"7eabb27d6c9d8a7d20d1131c2d9d6857be779b6b31a57e8d4e455b63ba541a9f", // develop 6acb1f4 (raccourci Alt droit + K)
		"fdfc5b25d361c8f436d10297ac4ce30a5515241a176c19e15e801928419244cb", // develop 6cb472e (ÉNERGIE et PRÊT VOL séparées)
		"a802b8838ac4267aa5666e43371050efd003ea2494e58a6d3f3e72d2c50d79cb", // develop 684148c (PORTES et TRAIN en ON et OFF)
		"79eecaaf4c15765cc2992858b516a23e79063c5be9d40add714d675c8aac099f", // develop 38b2169 (PRÉCISION sous le nom ESP)
		"8afe52d31cb127118f5b62a5984f302a04bfbedad32fae00b9fdf777b1691d5f", // develop 88eb601 (PRÉCISION aussi sur BORD de la Tablette)
		"62d51da667ac25157a2277a463726ffc37d8364b1c19602c285823f22f2f3d24", // develop af86d0b (TRAIN en SORTI et RENTRÉ)
		"83508dc21f9aea75efb0c03a0481faacf75ee753414a718dbbd2e8d0f208a052", // develop 2b34994 (LIM − et LIM + sur BORD)
		"17458d7c62718526793a047fb49dcd5f748ca438e125ac097c433a70a11548ca", // develop e69b925 (avant ÉNERGIE en bas à droite de PILOTE)
		"8e4942e0aaaeed42295ac483ea5d0e28e87d698b3feb82751150482c9f6260b9", // develop 8e5cf84 (ATC et ATC CARGO à part sur PILOTE)
		"0a08d1be42c8b99d78368ec0440516ad6a2378d60628b3f3c8976d1618a327b9", // develop d7f7e41 (ATC et ATC CARGO à part sur À PIED et RÉGLAGES)
		"749134ecc1a208dc70a15d3480cfe0597444efe54bb239854a30ba94df32c72a", // develop 227a9d4 (zone Mode OP par-dessus des touches de PILOTE)
		"8c1e5ecf810d1074a9b81aca929ec9690c0f78871e2da4828b246a870397f445", // develop 22b67c7 (BOOST, VITESSE et jauges à part sur PILOTE)
		"1f0a14a3b8effc6fff988aa8f216990c4092d3cfda05987c4017ed39602e3a43", // develop 6661363 (MODE OP et ses touches sur PILOTE)
		"7a32248517fa71a1cf1245806fa8f4321919db647b5835f5e4cd782a2b9ffbe5", // develop c75c0cf (rangée Mode OP en bas de BORD)
		"5b3db2915a5a0fad850a020a06bd58755e090ac1a7bcd9ec26bd106e99acc765", // develop af1b5fc (rangées Mode OP et ÉNERGIE de BORD en touches séparées, Tablette)
		"6b2f41e8255ad0d0a1e40d56b3c42a78d247083878fcedde4b2d27474e3c278f", // develop 1c89f70 (anciennes icônes de RAVITAIL et FEUX, pas d'interrupteur à bascule)
		"a4ac538ec9efd4995d2f7c7ad0df4e3d053b5422f75841c4eac1a9da7ea6451a", // develop 7c27140 (BORD, Tablette : DÉCOUPLÉ au début de la 4e rangée, COMP VNT dans la 2e)
		"8459a87a7647d7ee12262c222e865f1f448fc029f644ccc9564f32499605b8f6", // develop 022709b (BORD, Tablette : contrôle de vol en touches séparées, AMARRAGE et HÉLER sur la dernière rangée)
		"428f3b08050736ef41f635df2bc2d70450191231c87a7189846448a9a8509e3e", // develop 59f91ee (BORD, Tablette : bloc MODE OP sur une rangée, la dernière vide)
		"c160451cb720b70c124fd5966a3455d9ba29e6f0f2f1974a6208df1cff17b9e3", // develop 6174d94 (BORD, Tablette : tourelles et quatre interrupteurs en touches séparées, BCL avant ARMES)
		"c1a856e4c0502d2fd682e3db784700b4a6cee1cba384605268c20892779a1c2d", // develop 211f4af (BORD, Tablette : bloc Circuit sans niveaux)
		"3b210b86115d3c01eceee6f031ea04fd2630588fdb9516379b781d0d40610fba", // develop 54f243f (BORD, Tablette : bloc Circuit sur une rangée, vide sous le bloc MODE OP)
		"75a66f4eee422f53cc1d11b471b5a130778602a4da487f9d768b2635b0bedbf0", // develop eeeb8a6 (BORD, Tablette : pas de liste d'armes, quatre places vides)
		"379294ff27d07853266ba8bfc893794832bbad7957da36e02e7e6fb0d7669fb0", // develop 9e20dea (PILOTE en quatre rangées)
		"de95a415b0d6cfbb000af1f8308c4989b29e5b58b986b350c3ab34f81167138d", // develop 5ea7a7b (PILOTE et BORD sur 8 colonnes)
		"6198f4df9c8a1bb8d7a0a81b07cc5e14e92e58e4cd3bc312157afe1fb52d7dc1", // develop 5b9d2b3 (BORD sur 9 colonnes, PILOTE sur 8)
		"ede30168ebbf15be71d717cbaa326349eadf72f568215fa1c20b4b757b6eaae6", // develop 8886962 (émotes et VR en dossiers, MODE OP, PARLER et commandes de vaisseau sur À PIED)
		"75c56dc4f935e60a120cd26d93259bd450bed22cb4dd4f88c0a442e2bdb6b20e", // jusqu'à 0.18.0 (avant les touches du mode MISSILES)
		"cccbf986ae4bdcb057b4b6a426870fcb320dfd7a985ca8693a4790ef9c4cc801", // develop fa2f6cc (À PIED sans bandeau d'état)
		"f967fee06ed679f900b9b49d53a725669cdc45c88b94b043bcc80f630c022378", // develop cd4f284 (mode RÉCUP avec MOD G, MOD D et MOD STR, CARDANS)
		"db0823f14c290a712e2d24e9bcb020949e4300f68e3073e514cc7b49bae18222", // develop 9b49aa1 (mode RÉCUP avec GAUCHE, DROITE et GRATTAGE)
		"5c6effc8f99c5e7f62bd921f8dfa1c84a642fe0e4f5e2a657311924a55a30246", // develop deb87a1 (SURFACES devient ATMO)
		"102fccebefc9d9ad401cfbc672a6073f2a9d58234d0170161e5e7d0fc96cd354", // develop 79e4c6f (PRÉCISION et RÉGUL échangés)
		"09049d1922698e4608442a56a251e07fd3a1665fae2f246b8dd80c1d1f92a6a0", // develop bb2fbbd (BORD sans EXIT)
		"5f7ac0ec7aed38ec642a2006140caed498e130e1b669a64f56aa78c359e1383b", // develop d410a43 (EXIT hors du cadre des tourelles, sans appui long)
		"eec4be0c035c789d7096f62452f9376976e546d8343565f8aac1452eb4d7f679", // develop 81cb2ea (DIVERS sans les courbes)
		"b984ea92b73123a33c8492ad57a6f89d3f4816a8c137ea2a500d16dae116493f", // develop c92c8bf (GSF BST et FREIN sur BORD et RÉGLAGES)
		"0821e78c331f9888bbdf2300c74b4d54ea793ee2e016ca8b28afa834a471f867", // develop d760425 (KEEP ALIVE sur deux cases, alertes sous les performances)
	},
}

// installDefault écrit un fichier par défaut absent, ou met à jour un
// fichier resté tel que DRCTouch l'avait écrit. Un fichier modifié à la main
// n'est jamais touché.
func installDefault(dir, name string) error {
	p := filepath.Join(dir, name)
	want, _ := defaults.ReadFile("defaults/" + name)
	have, err := os.ReadFile(p)
	switch {
	case errors.Is(err, os.ErrNotExist):
	case err != nil:
		return err
	default:
		sum := sha256.Sum256(have)
		if !slices.Contains(previousDefaults[name], hex.EncodeToString(sum[:])) {
			return nil
		}
	}
	return os.WriteFile(p, want, 0o644)
}

// OfficialAction est une action de la liste publiée par CIG.
type OfficialAction struct {
	Name     string `json:"name"`
	Category string `json:"category"`
	Holdable bool   `json:"holdable"`
}

// OfficialActions renvoie la liste des actions déclenchables publiée par CIG
// (copie intégrée ; le jeu reste l'autorité à l'exécution).
func OfficialActions() []OfficialAction {
	b, _ := defaults.ReadFile("defaults/actions-officielles.json")
	var f struct {
		Actions []OfficialAction `json:"actions"`
	}
	_ = json.Unmarshal(b, &f)
	return f.Actions
}

// Settings renvoie une copie des réglages.
func (s *Store) Settings() Settings {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.settings
}

// Update modifie les réglages et les enregistre.
func (s *Store) Update(f func(*Settings)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	f(&s.settings)
	return s.save()
}

func (s *Store) save() error {
	b, err := json.MarshalIndent(s.settings, "", "  ")
	if err != nil {
		return err
	}
	p := filepath.Join(s.Dir, "config.json")
	if err := os.WriteFile(p+".tmp", b, 0o600); err != nil {
		return err
	}
	return os.Rename(p+".tmp", p)
}

// SetPassphrase enregistre une phrase secrète saisie à la main (chiffrée).
// Une chaîne vide revient à la détection automatique.
func (s *Store) SetPassphrase(p string) error {
	sealed := ""
	if p != "" {
		b, err := s.box.Seal([]byte(p))
		if err != nil {
			return err
		}
		sealed = base64.StdEncoding.EncodeToString(b)
	}
	return s.Update(func(st *Settings) { st.PassphraseSealed = sealed })
}

// Passphrase renvoie la phrase secrète du jeu et d'où elle vient : saisie à
// la main, sinon USER.cfg (server.game.telemetry.passphrase), sinon le profil
// Star Citizen (attributes.xml), où le jeu enregistre celle qu'il génère.
// Elle est relue à chaque appel : après « Regenerate » dans le jeu, la
// nouvelle phrase est prise en compte sans rien faire.
func (s *Store) Passphrase() (string, string) {
	st := s.Settings()
	if st.PassphraseSealed != "" {
		if b, err := base64.StdEncoding.DecodeString(st.PassphraseSealed); err == nil {
			if p, err := s.box.Open(b); err == nil {
				return string(p), "saisie"
			}
		}
	}
	root, channel := s.Install()
	if root == "" {
		return "", ""
	}
	if cfg, err := ReadUserCfg(root, channel); err == nil && cfg[CfgPassphrase] != "" {
		return cfg[CfgPassphrase], "USER.cfg " + channel
	}
	if p, err := ReadProfilePassphrase(root, channel); err == nil && p != "" {
		return p, "profil " + channel
	}
	return "", ""
}

// Channels sont les canaux de Star Citizen, essayés après celui configuré.
var Channels = []string{"LIVE", "PTU", "EPTU", "TECH-PREVIEW"}

// Install trouve le dossier et le canal du jeu à utiliser. Le canal
// configuré (LIVE par défaut) est pris dès qu'il est installé, même si son
// profil n'a pas encore de phrase secrète : DRCTouch pointe sur la LIVE et
// ne bascule pas sur le PTU parce qu'une ancienne phrase y traîne. Les
// autres canaux ne servent que si le canal configuré n'est installé nulle
// part : d'abord celui dont le profil contient une phrase secrète, sinon le
// premier installé.
func (s *Store) Install() (root, channel string) {
	st := s.Settings()
	dirs := StarCitizenDirs(st.StarCitizenDir)
	for _, r := range dirs {
		if isDir(filepath.Join(r, st.Channel)) {
			return r, st.Channel
		}
	}
	firstRoot, firstChannel := "", ""
	for _, r := range dirs {
		for _, c := range Channels {
			if c == st.Channel || !isDir(filepath.Join(r, c)) {
				continue
			}
			if firstRoot == "" {
				firstRoot, firstChannel = r, c
			}
			if cfg, err := ReadUserCfg(r, c); err == nil && cfg[CfgPassphrase] != "" {
				return r, c
			}
			if p, err := ReadProfilePassphrase(r, c); err == nil && p != "" {
				return r, c
			}
		}
	}
	return firstRoot, firstChannel
}

func isDir(p string) bool {
	fi, err := os.Stat(p)
	return err == nil && fi.IsDir()
}

// Buttons lit actions.json.
func (s *Store) Buttons() (map[string]*actions.Button, error) {
	b, err := os.ReadFile(filepath.Join(s.Dir, "actions.json"))
	if err != nil {
		return nil, err
	}
	var f struct {
		Buttons map[string]*actions.Button `json:"buttons"`
	}
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, fmt.Errorf("actions.json illisible : %w", err)
	}
	return f.Buttons, nil
}

// Deck lit deck.json : les profils du mode Deck (touches et molettes façon
// Stream Deck, importés de StarDeck par scripts/import-stardeck.py). Comme
// layout.json, le serveur ne l'interprète pas : il le sert à la page web.
func (s *Store) Deck() ([]byte, error) {
	b, err := os.ReadFile(filepath.Join(s.Dir, "deck.json"))
	if err != nil {
		return nil, err
	}
	if !json.Valid(b) {
		return nil, errors.New("deck.json n'est pas du JSON valide")
	}
	return b, nil
}

// Layout lit layout.json.
func (s *Store) Layout() (Layout, error) {
	b, err := os.ReadFile(filepath.Join(s.Dir, "layout.json"))
	if err != nil {
		return nil, err
	}
	if !json.Valid(b) {
		return nil, errors.New("layout.json n'est pas du JSON valide")
	}
	return b, nil
}

// GameAddress renvoie l'adresse du service du jeu : celle de config.json si
// elle a été changée, sinon 127.0.0.1 et le port de USER.cfg
// (grpc.client.server.port), sinon 127.0.0.1:2942.
func (s *Store) GameAddress() string {
	st := s.Settings()
	if st.GameAddress != "" && st.GameAddress != Defaults().GameAddress {
		return st.GameAddress
	}
	if root, channel := s.Install(); root != "" {
		if cfg, err := ReadUserCfg(root, channel); err == nil {
			if port, err := strconv.Atoi(cfg[CfgPort]); err == nil && port >= 1024 && port <= 65535 {
				return net.JoinHostPort("127.0.0.1", strconv.Itoa(port))
			}
		}
	}
	return Defaults().GameAddress
}

// SchemaDir est le dossier où déposer un schéma .proto plus récent.
func (s *Store) SchemaDir() string { return filepath.Join(s.Dir, "proto") }
