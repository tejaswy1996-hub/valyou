// Turns what the reader found plus the user's cards into ways to pay, then one pick per priority.
// The card maths is the pick engine's (VE). This file only decides what goes in and how the answers rank.
globalThis.ValyouPlan = (() => {
  const r2 = (n) => Math.round(n * 100) / 100;
  const inr = (n) => '₹' + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(r2(n)) ? 0 : 2, maximumFractionDigits: 2 });
  const fmtDate = (s) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const todayIst = (now = Date.now()) => new Date(now + 5.5 * 36e5).toISOString().slice(0, 10);
  const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

  /** Saved settings → the engine's wallet. Cards: [{ id, networks, statementDay, dueDay }]. */
  function walletOf(settings) {
    return {
      bankUpi: false,
      cards: settings.cards.map((c) => ({
        card_id: c.id, networks: c.networks, statementDay: c.statementDay || undefined, dueDay: c.dueDay || undefined,
        cycleStartDay: c.statementDay ? (c.statementDay % 28) + 1 : 1,
      })),
    };
  }

  const UPI_APPS = [
    { id: 'gpay', name: 'Google Pay' }, { id: 'pop', name: 'POP' }, { id: 'phonepe', name: 'PhonePe' }, { id: 'paytm', name: 'Paytm' },
    { id: 'cred', name: 'CRED' }, { id: 'navi', name: 'Navi' }, { id: 'amazonpay', name: 'Amazon Pay' }, { id: 'bhim', name: 'BHIM' },
  ];

  /**
   * A Valyou wallet file, a backup from the Valyou app, or an older card list → the extension's settings.
   * Credit or debit is always taken from the catalogue, so a card in the wrong list still lands in the right group.
   */
  function settingsFrom(j, cat) {
    const byId = new Map(cat.cards.map((c) => [c.id, c]));
    const day = (v) => { const n = Math.round(+v); return n >= 1 && n <= 31 ? n : null; };
    const list = (x) => (Array.isArray(x) ? x : []);
    const seen = new Set();
    const cards = [...list(j.creditCards), ...list(j.debitCards), ...list(j.cards)].map((c) => {
      const id = c.id || c.card_id, k = byId.get(id);
      if (!k || seen.has(id)) return null;
      seen.add(id);
      const nets = (c.networks || k.networks.filter((n) => new RegExp(n, 'i').test(c.variant || ''))).filter((n) => k.networks.includes(n));
      const debit = k.card_type === 'debit';
      return { id, networks: nets.length || debit ? nets : [k.networks[0]], statementDay: debit ? null : day(c.statementDay), dueDay: debit ? null : day(c.dueDay) };
    }).filter(Boolean);
    const bankAccounts = list(j.bankAccounts).filter((b) => b && b.id && b.name).map((b) => ({ id: String(b.id), name: String(b.name).slice(0, 40), netbanking: b.netbanking !== false }));
    const linkable = new Set([...bankAccounts.map((b) => b.id), ...cards.filter((c) => canLink(c, cat)).map((c) => c.id)]);
    const upiApps = list(j.upiApps || j.apps).map((a) => (typeof a === 'string' ? { id: a } : a)).filter((a) => UPI_APPS.some((u) => u.id === a.id))
      .map((a) => ({ id: a.id, linked: list(a.linked).filter((x) => linkable.has(x)) }));
    return { cards, bankAccounts, upiApps, salaryDay: day(j.salaryDay ?? j.prefs?.salaryDay), used: {} };
  }
  /** "ICICI Bank Net Banking" and "ICICI Bank savings" → "icici". Empty when no bank is named. */
  const bankWord = (t) => t.toLowerCase().replace(/[^a-z& ]+/g, ' ').replace(/\b(net ?banking|bank|savings|salary|current|account|of|india|all|any|a|c)\b/g, ' ').replace(/\s+/g, ' ').trim();
  /** Only RuPay credit cards can be added to a UPI app. */
  const canLink = (c, cat) => c.networks.includes('RuPay') && cat.cards.find((k) => k.id === c.id)?.card_type !== 'debit';

  /** The cashback limit that matters for online spending on this card, if it has one in rupees or points. */
  function onlineCap(card) {
    const r = card.rules.find((x) => x.cap && typeof x.cap.amount === 'number' && x.cap.unit !== 'spend_inr' && /online|all|amazon|partner/i.test(`${x.label} ${(x.applies_to.values || []).join(' ')}`));
    return r ? { ruleId: r.rule_id, amount: r.cap.amount, unit: r.cap.unit, period: r.cap.period } : null;
  }

  function usageOf(settings, wallet, cat, date) {
    let u = VE.emptyUsage();
    for (const [ruleId, e] of Object.entries(settings.used || {})) {
      try { u = VE.setCapUsed(u, cat, wallet, ruleId, e.amount, new Date(e.on + 'T06:30:00Z')); } catch (err) { /* card removed */ }
    }
    return u;
  }

  /** What the user said they have used of a limit, only if that was in the bill cycle we are in now. */
  function usedNow(settings, wallet, cat, ruleId, date) {
    const e = settings.used?.[ruleId];
    if (!e) return null;
    const key = (d) => Object.keys(VE.setCapUsed(VE.emptyUsage(), cat, wallet, ruleId, 0, new Date(d + 'T06:30:00Z')).caps)[0];
    return key(e.on) === key(date) ? e.amount : null;
  }

  /** reading: { price, quantity, coupon, offers:[row], offersState } */
  function build(reading, settings, cat, date = todayIst()) {
    const wallet = walletOf(settings);
    const usage = usageOf(settings, wallet, cat, date);
    const profile = { salaryDay: settings.salaryDay || undefined };
    const name = new Map(cat.cards.map((c) => [c.id, c]));
    const gross = reading.price * (reading.quantity || 1);
    const couponLive = reading.coupon && !(reading.coupon.expires && reading.coupon.expires < date);
    const coupon = couponLive ? reading.coupon.amount : 0;
    const due = r2(gross - coupon);
    const offers = reading.offers || [];

    const payFull = (wc, amount, on = date) => {
      try {
        return VE.pickCard({ amountInr: amount, merchant: 'Amazon', date: on, accepts: { card: true, upi: false } }, { cards: [wc], bankUpi: false }, cat, usage, { profile }).options[0] || null;
      } catch (e) { return null; }
    };
    const wayFull = (wc, o, off, note) => ({
      kind: 'full', cardId: wc.card_id, label: o.label, pay: r2(due - off), off: r2(off), note,
      back: o.points ? { type: 'points', amount: o.points.amount, currency: o.points.currency, value: o.rewardInr, basis: o.valueBasis } : o.rewardInr > 0 ? { type: 'cashback', value: o.rewardInr } : null,
      real: r2(due - off + o.costInr - o.rewardInr), dueDate: o.dueDate, statementDate: o.statementDate, freeDays: o.freeDays,
      datesKnown: o.timeline.known, credit: o.isCredit, capLeft: o.capLeft || null,
    });

    const ways = [], rejected = [], unranked = [], missed = [];
    for (const wc of wallet.cards) { const o = payFull(wc, due); if (o) ways.push(wayFull(wc, o, 0, null)); }

    // UPI: only the apps the user has, with what is linked in each. Whether Amazon takes a credit card on UPI from
    // another app is not confirmed, so these are listed but never the pick.
    for (const app of settings.upiApps || []) {
      const appName = UPI_APPS.find((u) => u.id === app.id).name;
      const engineApp = app.id === 'pop' ? 'POP app' : undefined;
      for (const link of app.linked || []) {
        const acc = (settings.bankAccounts || []).find((b) => b.id === link), wc = wallet.cards.find((c) => c.card_id === link);
        if (!acc && !(wc && canLink({ id: link, networks: wc.networks }, cat))) continue;
        const w = acc ? { cards: [], bankUpi: true, upiApps: [app.id] } : { cards: [{ ...wc, networks: ['RuPay'] }], bankUpi: false, upiApps: [app.id] };
        let o = null;
        try { const os = VE.pickCard({ amountInr: due, merchant: 'Amazon', date, accepts: { card: false, upi: true } }, w, cat, usage, { profile }).options; o = os.find((x) => x.upiApp === engineApp) || os.find((x) => !x.upiApp); } catch (e) { /* not possible here */ }
        if (!o) continue;
        const bonus = o.milestones.filter((m) => m.crossesNow && m.benefitValueInr).reduce((t, m) => t + m.benefitValueInr, 0);
        const c = wc || { card_id: link };
        ways.push({ ...wayFull(c, o, 0, null), kind: 'upi', label: `${acc ? acc.name : o.label.replace(/ on UPI.*/, '')} on ${appName} UPI`, bonus });
      }
    }

    // Netbanking: straight from the bank account, so no reward and nothing to pay later.
    const netbank = (acc, off, offer) => ({ kind: 'netbanking', cardId: acc.id, label: `${acc.name}, netbanking`, pay: r2(due - off), off, back: null, real: r2(due - off), freeDays: 0, credit: false, datesKnown: true, note: null, offer });
    const netAccounts = (settings.bankAccounts || []).filter((b) => b.netbanking);
    for (const acc of netAccounts) ways.push(netbank(acc, 0));

    for (const of of offers) {
      // A netbanking offer belongs to the bank account, never to that bank's cards.
      if (/net ?banking/i.test(of.cardText)) {
        const bank = bankWord(of.cardText);
        const mine = netAccounts.filter((a) => !bank || bankWord(a.name) === bank);
        if (of.save && !of.cashback) { if (mine.length) for (const a of mine) ways.push(netbank(a, of.save, of)); else missed.push(of); }
        continue;
      }
      // "HDFC Credit Card & Debit Card" is two offers in one line: ask the engine about each.
      const both = /credit/i.test(of.cardText) && /debit/i.test(of.cardText);
      const names = both ? [of.cardText.replace(/debit/gi, 'credit'), of.cardText.replace(/credit/gi, 'debit')] : [of.cardText];
      const matches = names.flatMap((n) => VE.matchOfferToWallet(n, wallet, cat)).filter((m) => m.match !== 'none');
      const ok = matches.filter((m) => m.eligible);
      if (!ok.length) {
        if (matches.length) rejected.push({ offer: of, cardId: matches[0].cardId, why: matches[0].note });
        else if (of.save && !of.cashback) missed.push(of);
        continue;
      }
      for (const m of ok) {
        const wc = wallet.cards.find((c) => c.card_id === m.cardId);
        const caution = m.match === 'exact' || !of.save ? null : 'Offer is for the bank’s cards in general. Select your card at payment and check the discount shows';
        // Cashback offers on a card are that card's own reward, which the engine already counts.
        if (of.cashback) continue;
        if (of.unclear) { unranked.push({ offer: of, cardId: m.cardId, label: payFull(wc, due)?.label || name.get(m.cardId).card_name, unclear: true }); continue; }
        if (of.kind === 'full') {
          const o = payFull(wc, r2(due - of.save));
          if (o && of.save) ways.push({ ...wayFull(wc, o, of.save, caution), offer: of });
          continue;
        }
        const label = VE.pickCard({ amountInr: 1000, merchant: 'Amazon', date }, { cards: [wc], bankUpi: false }, cat).options[0]?.label || name.get(m.cardId).card_name;
        if (!of.months || (!of.noCost && of.interestPct == null && !of.monthly)) { unranked.push({ offer: of, cardId: m.cardId, label }); continue; }
        // Amazon's instalment leaves out the coupon, so let the engine work it out again on the amount really due.
        const scaled = of.noCost || of.interestPct != null ? undefined : r2((of.monthly * (due - (of.save || 0))) / (gross - (of.save || 0)));
        const plan = VE.compareCheckoutOffers({ priceInr: due, merchant: 'Amazon', date, offers: [{ kind: 'emi', cardText: of.cardText, discountInr: of.save || 0, months: of.months, noCost: of.noCost, interestPct: of.interestPct, processingFeeInr: of.fee ?? undefined, monthlyInr: scaled }] },
          { cards: [wc], bankUpi: false }, cat, usage, { profile }).plans.find((p) => p.kind === 'emi');
        if (!plan) continue;
        ways.push({
          kind: 'emi', cardId: m.cardId, label, months: of.months, monthly: plan.monthlyInr, noCost: !!of.noCost, pay: r2(due - (of.save || 0)), off: of.save || 0, note: caution, offer: of,
          extra: r2(plan.totalPaidInr - (due - (of.save || 0))), feeKnown: of.fee != null, back: plan.rewardsInr > 0 ? { type: 'points', value: plan.rewardsInr } : null,
          real: plan.effectiveCostInr, dueDate: plan.firstDueDate, datesKnown: !!(wc.statementDay && wc.dueDay), credit: true,
        });
      }
    }

    const byReal = (a, b) => a.real - b.real || (b.freeDays || 0) - (a.freeDays || 0);
    ways.sort(byReal);
    const full = ways.filter((w) => w.kind === 'full');
    const dated = full.filter((w) => w.credit && w.datesKnown);
    const later = [...dated].sort((a, b) => b.freeDays - a.freeDays || byReal(a, b));
    const parts = ways.filter((w) => w.kind === 'emi');
    const value = ways.find((w) => w.kind !== 'upi') || null;

    // Would paying just after the next bill date be better? Only worth saying when it is a few days away.
    let wait = null;
    const wc = value && value.kind === 'full' && !value.off && wallet.cards.find((c) => c.card_id === value.cardId);
    if (wc && value.datesKnown && value.credit) {
      const on = addDays(value.statementDate, 1);
      const days = dayDiff(date, on);
      const o = days > 0 && days <= 7 ? payFull(wc, due, on) : null;
      if (o && o.freeDays - value.freeDays >= 7) wait = { on, days, dueDate: o.dueDate, more: r2(o.rewardInr - value.back?.value || 0), couponDies: !!(coupon && reading.coupon.expires && reading.coupon.expires < on), couponUnknown: !!(coupon && !reading.coupon.expires) };
    }

    const cap = value?.kind === 'full' && onlineCap(name.get(value.cardId));
    return {
      date, gross, coupon, couponExpired: !!(reading.coupon && !couponLive), due, ways, rejected, unranked,
      missed: missed.sort((a, b) => b.save - a.save),
      picks: { value, later: later[0] || null, parts: parts[0] || null },
      undated: full.filter((w) => w.credit && !w.datesKnown).map((w) => w.label),
      wait,
      cap: cap && value.kind === 'full' ? { ...cap, used: usedNow(settings, wallet, cat, cap.ruleId, date) } : null,
    };
  }

  return { build, settingsFrom, canLink, UPI_APPS, walletOf, onlineCap, usedNow, inr, fmtDate, todayIst };
})();
