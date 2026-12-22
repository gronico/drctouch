package actions

import "context"

// Conn est une connexion d'un appareil. Chaque appui et chaque demande de
// confirmation appartient à la connexion qui l'a fait : la fermer ne rend que
// ce qu'elle tient, pas ce que le même appareil tient sur une autre (nouvelle
// liaison après une coupure, deuxième onglet).
type Conn struct {
	e       *Engine
	device  string
	id      uint64          // 0 : appel direct au moteur, sans connexion
	pressed map[string]bool // boutons déjà touchés sur cette connexion (sous e.mu)
}

// Connect ouvre une connexion pour un appareil. À fermer avec Close.
func (e *Engine) Connect(device string) *Conn {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.lastConn++
	return &Conn{e: e, device: device, id: e.lastConn, pressed: map[string]bool{}}
}

// direct est l'appareil appelé sans connexion (Engine.Press, Engine.Release…).
func (e *Engine) direct(device string) *Conn {
	return &Conn{e: e, device: device, pressed: map[string]bool{}}
}

// PressAsync enregistre l'appui tout de suite, puis l'exécute dans sa propre
// tâche : un appel lent au jeu ne bloque pas l'appelant. Un ReleaseAsync
// appelé après PressAsync agit toujours sur cet appui. reply reçoit la
// réponse, avant tout appel à notify.
func (c *Conn) PressAsync(ctx context.Context, button string, canAct bool, reply, notify func(Result)) {
	run := c.begin(button, canAct, notify)
	go run(ctx, reply)
}

// ReleaseAsync note le relâchement tout de suite, puis le termine dans sa
// propre tâche (touches levées, durée envoyée au jeu).
func (c *Conn) ReleaseAsync(button string, notify func(Result)) {
	if finish := c.end(button, notify); finish != nil {
		go finish()
	}
}

// Close rend ce que cette connexion tient encore et oublie ses demandes de
// confirmation. À appeler quand plus aucun appui ne peut en arriver.
func (c *Conn) Close() {
	c.e.releaseWhere(func(o *Conn) bool { return o.device == c.device && o.id == c.id })
}

// canEndLocked dit si un relâchement reçu ici peut terminer l'appui p du même
// appareil et du même bouton. Le sien, toujours. Celui d'une autre connexion,
// seulement si le bouton est protégé (cela ne peut qu'annuler) et n'a pas encore
// été touché ici : c'est alors le relâchement que la page renvoie après une
// coupure, toujours avant un nouvel appui (press-core.js). Un doigt levé dans un
// onglet ne termine donc jamais l'appui d'un autre onglet.
func (c *Conn) canEndLocked(p *pendingPress) bool {
	return p.conn.id == c.id || (c.e.buttons[p.button].Protect != ProtectNone && !c.pressed[p.button])
}

// takeKeys donne à p les touches que l'appui old tient encore, sans les lever :
// p les lèvera, une seule fois. Renvoie false si old n'en tient aucune (action
// native, appui refusé).
func (e *Engine) takeKeys(p, old *pendingPress) bool {
	<-old.ready
	p.keysDown = old.keysDown
	e.closeLane(old)
	return p.keysDown != nil
}
