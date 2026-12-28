package actions

import (
	"context"
	"time"
)

// Appuis et relâchements.
//
// Un appui se fait en deux temps. begin l'enregistre sous un seul verrou, sans
// rien appeler de lent ; la suite (premier plan, touches, jeu) se fait
// ensuite, éventuellement dans une autre tâche. Le relâchement suit le même
// chemin avec end. L'ordre des appels à begin et end suffit donc à fixer ce
// qui se passe : un relâchement arrivé pendant que l'appui démarre encore est
// retenu, puis joué dès que les touches sont enfoncées.

// pendingPress est un appui tenu (bouton maintenu ou protégé), de son
// enregistrement à son relâchement.
type pendingPress struct {
	device, button string
	conn           *Conn        // connexion qui tient l'appui
	notify         func(Result) // suite de l'appui, envoyée à cette connexion
	start          time.Time
	timer          *time.Timer // fin d'appui long, ou relâchement de sécurité
	done           bool        // relâché, annulé, déclenché ou refusé
	keysDown       []Key       // touches enfoncées (lu après ready)
	failed         bool        // l'appui n'a rien donné (lu après ready)

	prev  <-chan struct{} // fin de l'appui tenu précédent du même bouton
	ready chan struct{}   // fermé quand l'appui a fini de démarrer et a répondu
	ended chan struct{}   // fermé quand les touches sont rendues
}

// Press traite l'appui d'un bouton et attend sa réponse. Pour un bouton
// protégé ou maintenu, le résultat final arrive par notify (relâchement, fin
// d'appui long).
func (e *Engine) Press(ctx context.Context, device, button string, notify func(Result)) Result {
	var res Result
	e.begin(device, button, notify)(ctx, func(r Result) { res = r })
	return res
}

// PressAsync est Conn.PressAsync, sans connexion.
func (e *Engine) PressAsync(ctx context.Context, device, button string, reply, notify func(Result)) {
	e.direct(device).PressAsync(ctx, button, reply, notify)
}

// Release traite le relâchement d'un bouton et attend qu'il soit fait.
func (e *Engine) Release(device, button string, notify func(Result)) {
	if finish := e.end(device, button, notify); finish != nil {
		finish()
	}
}

// ReleaseAsync est Conn.ReleaseAsync, sans connexion.
func (e *Engine) ReleaseAsync(device, button string, notify func(Result)) {
	e.direct(device).ReleaseAsync(button, notify)
}

// pressRun est la partie d'un appui qui peut être lente.
type pressRun func(ctx context.Context, reply func(Result))

func (e *Engine) begin(device, button string, notify func(Result)) pressRun {
	return e.direct(device).begin(button, notify)
}

func (e *Engine) end(device, button string, notify func(Result)) func() {
	return e.direct(device).end(button, notify)
}

// begin décide du sort d'un appui et l'enregistre, sous un seul verrou.
//
// Un appareil n'a qu'un appui en cours par bouton. S'il appuie depuis une autre
// connexion, le dernier appui l'emporte : un appui protégé repart de zéro et
// l'ancien est annulé ; une touche encore enfoncée passe au nouvel appui sans
// être levée (takeKeys), avec un nouveau délai de sécurité.
func (c *Conn) begin(button string, notify func(Result)) pressRun {
	notify = orSilent(notify)
	e, device := c.e, c.device
	refuse := func(st string) pressRun {
		return func(_ context.Context, reply func(Result)) {
			reply(e.audit(device, button, Result{Button: button, Status: st}))
		}
	}
	// Réponse immédiate, sans trace dans le journal des actions.
	ignore := func(st string) pressRun {
		return func(_ context.Context, reply func(Result)) { reply(Result{Button: button, Status: st}) }
	}
	b, ok := e.buttons[button]
	if !ok {
		return refuse(StatusUnknownButton)
	}

	e.mu.Lock()
	defer e.mu.Unlock()
	c.pressed[button] = true
	now := time.Now()
	if t, ok := e.lastPress[button]; ok && now.Sub(t) < e.debounce(b) {
		return ignore(StatusDebounced)
	}
	e.lastPress[button] = now
	old := e.pending[key(device, button)] // tenu par une autre connexion du même appareil
	if old != nil && old.conn.id == c.id {
		return ignore(StatusHolding)
	}

	switch {
	case b.Protect != ProtectNone:
		if old != nil {
			e.claimLocked(old)
		}
		p := e.registerLocked(c, button, notify, now)
		p.timer = time.AfterFunc(time.Duration(b.HoldMs)*time.Millisecond, func() { e.longPressDone(p, b, notify) })
		return func(_ context.Context, reply func(Result)) {
			if old != nil {
				e.finish(old, old.notify)
			}
			reply(Result{Button: button, Status: StatusHolding})
			close(p.ready)
		}

	case b.Mode == ModeHold:
		via := e.routeLocked(b)
		if via == "native" && !e.holdable[b.Native] {
			// Le jeu refuse hold_ms sur cette action : touches si possible,
			// sinon simple appui natif.
			if b.keys == nil {
				break
			}
			via = "keys"
		}
		if via == "" {
			return refuse(StatusUnavailable)
		}
		if old != nil {
			e.claimLocked(old)
		}
		p := e.registerLocked(c, button, notify, now)
		return func(_ context.Context, reply func(Result)) {
			defer close(p.ready)
			if old != nil && e.takeKeys(p, old) {
				via = "keys"
				e.armSafety(p, notify)
			} else if via == "keys" {
				if r, ok := e.holdKeys(p, b, notify); !ok {
					reply(e.audit(device, button, r))
					return
				}
			}
			reply(Result{Button: button, Status: StatusHolding, Via: via})
		}
	}
	return func(ctx context.Context, reply func(Result)) { reply(e.execute(ctx, device, button, b)) }
}

// debounce est l'écart minimal entre deux appuis d'un bouton. La limite de
// 200 ms vient du jeu et ne vaut que pour les actions natives : un bouton
// « touches seulement » (plus, moins…) peut être tapé plus vite, juste assez
// espacé pour que les frappes ne se mêlent pas.
func (e *Engine) debounce(b *Button) time.Duration {
	if b.Native == "" || b.Prefer == "keys" {
		return min(e.opt.Debounce, time.Duration(b.TapMs+20)*time.Millisecond)
	}
	return e.opt.Debounce
}

// registerLocked crée un appui tenu, verrou déjà pris.
func (e *Engine) registerLocked(c *Conn, button string, notify func(Result), now time.Time) *pendingPress {
	k := key(c.device, button)
	p := &pendingPress{
		device: c.device, button: button, conn: c, notify: notify, start: now,
		prev: e.lanes[k], ready: make(chan struct{}), ended: make(chan struct{}),
	}
	e.pending[k] = p
	e.lanes[k] = p.ended
	return p
}

// claimLocked retire un appui de la liste ; false s'il est déjà terminé.
// Un seul appelant (relâchement, minuterie, déconnexion) l'obtient.
func (e *Engine) claimLocked(p *pendingPress) bool {
	if p.done {
		return false
	}
	p.done = true
	delete(e.pending, key(p.device, p.button))
	if p.timer != nil {
		p.timer.Stop()
	}
	return true
}

func (e *Engine) claim(p *pendingPress) bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.claimLocked(p)
}

// closeLane annonce que les touches de l'appui sont rendues : l'appui suivant
// du même bouton peut enfoncer les siennes.
func (e *Engine) closeLane(p *pendingPress) {
	e.mu.Lock()
	if k := key(p.device, p.button); e.lanes[k] == p.ended {
		delete(e.lanes, k)
	}
	e.mu.Unlock()
	close(p.ended)
}

// holdKeys enfonce les touches d'un bouton maintenu ; en cas de refus,
// renvoie la réponse à donner et false.
func (e *Engine) holdKeys(p *pendingPress, b *Button, notify func(Result)) (Result, bool) {
	if p.prev != nil {
		<-p.prev // l'appui précédent finit de lever les mêmes touches
	}
	keys, _ := e.keysOf(b)
	r, ok := e.checkForeground(p.button)
	if ok {
		if err := e.kb.Down(keys); err != nil {
			r, ok = keyError(p.button, err), false
		}
	}
	if !ok {
		p.failed = true
		if e.claim(p) {
			e.closeLane(p)
		} // sinon un relâchement est déjà passé : il attend ready et libère la place
		return r, false
	}
	p.keysDown = keys
	e.armSafety(p, notify)
	return Result{}, true
}

// armSafety lance le relâchement de sécurité d'un appui dont les touches sont
// enfoncées : on ne laisse jamais une touche enfoncée indéfiniment.
func (e *Engine) armSafety(p *pendingPress, notify func(Result)) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if p.done {
		return
	}
	p.timer = time.AfterFunc(e.opt.MaxKeyHold, func() {
		if e.claim(p) {
			e.finish(p, notify)
		}
	})
}

// longPressDone est appelé quand un bouton protégé a été tenu assez longtemps.
func (e *Engine) longPressDone(p *pendingPress, b *Button, notify func(Result)) {
	if !e.claim(p) {
		return
	}
	<-p.ready // HOLDING part toujours avant la suite
	e.closeLane(p)
	if b.Protect == ProtectConfirm {
		notify(Result{Button: p.button, Status: StatusConfirmRequired, Token: p.conn.newConfirm(p.button)})
		return
	}
	notify(e.execute(context.Background(), p.device, p.button, b))
}

// newConfirm crée le jeton du deuxième appui, demandé par cette connexion.
func (c *Conn) newConfirm(button string) string {
	e := c.e
	tok, now := newToken(), time.Now()
	e.mu.Lock()
	defer e.mu.Unlock()
	// Demandes laissées sans réponse, de toutes les connexions : sans ce ménage, elles resteraient
	// jusqu'à la fermeture de la leur. Une demande tout juste expirée est gardée : confirmée trop
	// tard, elle répond avec son bouton et va au journal.
	for t, old := range e.confirms {
		if now.Sub(old.expires) > confirmKept {
			delete(e.confirms, t)
		}
	}
	e.confirms[tok] = confirmToken{device: c.device, conn: c, button: button, expires: now.Add(e.opt.ConfirmWindow)}
	return tok
}

// end retire l'appui en cours et renvoie de quoi le terminer ; nil s'il n'y
// en a pas (déjà terminé, bouton jamais tenu, ou tenu par une autre connexion :
// voir canEndLocked).
func (c *Conn) end(button string, notify func(Result)) func() {
	notify = orSilent(notify)
	e, device := c.e, c.device
	e.mu.Lock()
	defer e.mu.Unlock()
	p := e.pending[key(device, button)]
	if p == nil || !c.canEndLocked(p) || !e.claimLocked(p) {
		return nil
	}
	// La durée est celle du doigt : mesurée ici, pas quand la suite s'exécute.
	held := time.Since(p.start)
	return func() {
		b := e.buttons[button]
		if b.Protect != ProtectNone || p.usesKeys() {
			e.finish(p, notify)
			return
		}
		e.closeLane(p)
		// Action native maintenue : le jeu reçoit la durée réelle d'appui.
		ms := uint32(min(max(held.Milliseconds(), 50), MaxNativeHoldMs))
		notify(e.native(context.Background(), device, button, b, ms))
	}
}

// usesKeys attend la fin du démarrage et dit si l'appui est passé par les
// touches (enfoncées, ou refusées).
func (p *pendingPress) usesKeys() bool {
	<-p.ready
	return p.failed || p.keysDown != nil
}

// orSilent : les automatismes (Keep Alive, ping) n'attendent pas de suite et passent nil. Un bouton
// maintenu ou protégé dans un actions.json modifié en aurait une, plus tard, hors de leur appel.
func orSilent(notify func(Result)) func(Result) {
	if notify == nil {
		return func(Result) {}
	}
	return notify
}

// finish termine un appui déjà retiré de la liste : touches levées, ou appui
// long annulé.
func (e *Engine) finish(p *pendingPress, notify func(Result)) {
	<-p.ready
	var err error
	if p.keysDown != nil {
		err = e.kb.Up(p.keysDown)
	}
	e.closeLane(p)
	switch {
	case e.buttons[p.button].Protect != ProtectNone:
		notify(e.audit(p.device, p.button, Result{Button: p.button, Status: StatusCancelled}))
	case err != nil:
		notify(keyError(p.button, err))
	case p.keysDown != nil:
		notify(Result{Button: p.button, Status: StatusReleased, Via: "keys"})
	}
	// Reste l'appui refusé (déjà dit dans sa réponse) et l'action native
	// interrompue par une déconnexion : on n'envoie rien.
}

// ReleaseAll relâche tout ce qu'un appareil tient encore, sur toutes ses
// connexions (révocation).
func (e *Engine) ReleaseAll(device string) {
	e.releaseWhere(func(c *Conn) bool { return c.device == device })
}

// releaseWhere relâche les appuis et oublie les demandes de confirmation des
// connexions choisies.
func (e *Engine) releaseWhere(match func(*Conn) bool) {
	e.mu.Lock()
	var held []*pendingPress
	for _, p := range e.pending {
		if match(p.conn) && e.claimLocked(p) {
			held = append(held, p)
		}
	}
	for tok, c := range e.confirms {
		if match(c.conn) {
			delete(e.confirms, tok)
		}
	}
	e.mu.Unlock()
	for _, p := range held {
		e.finish(p, func(Result) {})
	}
}
