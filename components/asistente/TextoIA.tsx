/**
 * Render seguro (sin HTML) del texto que devuelve la IA: párrafos, viñetas
 * "- " / "* " / "1." y negritas **así**.
 */
function enLinea(texto: string, base: string) {
  return texto.split(/(\*\*[^*]+\*\*)/g).map((t, i) =>
    t.startsWith('**') && t.endsWith('**') && t.length > 4
      ? <strong key={`${base}-${i}`} className="font-semibold">{t.slice(2, -2)}</strong>
      : <span key={`${base}-${i}`}>{t}</span>
  );
}

export function TextoIA({ texto }: { texto: string }) {
  const bloques: React.ReactNode[] = [];
  let lista: { ordenada: boolean; items: string[] } | null = null;

  const cerrarLista = (k: number) => {
    if (!lista) return;
    const Tag = lista.ordenada ? 'ol' : 'ul';
    bloques.push(
      <Tag key={`l${k}`} className={`space-y-1 pl-5 ${lista.ordenada ? 'list-decimal' : 'list-disc'} marker:text-marca-500`}>
        {lista.items.map((it, i) => <li key={i}>{enLinea(it, `l${k}-${i}`)}</li>)}
      </Tag>
    );
    lista = null;
  };

  texto.replace(/\r/g, '').split('\n').forEach((cruda, k) => {
    const linea = cruda.trim().replace(/^#{1,6}\s+/, '');
    const vineta = linea.match(/^[-*•]\s+(.*)$/);
    const numerada = linea.match(/^\d+[.)]\s+(.*)$/);
    if (vineta || numerada) {
      const ordenada = Boolean(numerada);
      if (lista && lista.ordenada !== ordenada) cerrarLista(k);
      lista ??= { ordenada, items: [] };
      lista.items.push((vineta ?? numerada)![1]);
      return;
    }
    cerrarLista(k);
    if (linea) bloques.push(<p key={`p${k}`}>{enLinea(linea, `p${k}`)}</p>);
  });
  cerrarLista(-1);

  return <div className="space-y-2 break-words">{bloques}</div>;
}
