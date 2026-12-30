// Vad som hörs vid varje racehändelse.

/** @returns {{beep?:1|2, signal?:'count'|'go'|'false', say?:string, priority?:boolean}} */
export function announce(event) {
  const important = say => ({ say, priority: true });
  switch (event.type) {
    case 'count': return { signal: 'count', ...important({ 3: 'Tre', 2: 'Två', 1: 'Ett' }[event.n]) };
    case 'go': return { signal: 'go', ...important('Kör!') };
    case 'falseStart':
      return { signal: 'false', ...important(event.lanes.length === 2
        ? 'Tjuvstart, båda banorna!' : `Tjuvstart, bana ${event.lanes[0]}!`) };
    case 'lap': {
      const { lane, left, leader, decided } = event;
      if (decided) return { beep: lane }; // klipp inte av vinnarropet
      if (left === 1) return { beep: lane, ...important(`Sista varvet, bana ${lane}!`) };
      if (left > 1 && leader) return { beep: lane, say: `${lane === 1 ? 'Ettan' : 'Tvåan'}, ${left} kvar` };
      return { beep: lane };
    }
    case 'win': return important(event.lanes.length === 2 ? 'Oavgjort!' : `Bana ${event.lanes[0]} vinner!`);
    case 'notStill': return important('Jag väntar på att bilden ska bli stilla');
    default: return {};
  }
}
