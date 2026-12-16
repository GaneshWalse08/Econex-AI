/** Credit for the news provider(s) the stored headlines really came from, shown wherever headlines are used. */
export default function NewsCredit({ sources = [] }) {
  return (
    <p className="text-[11px] text-slate-500">
      {sources.length > 0 && (
        <>
          Headlines found through{' '}
          {sources.map((s, i) => (
            <span key={s.name}>{i > 0 && (i === sources.length - 1 ? ' and ' : ', ')}{s.url
              ? <a href={s.url} target="_blank" rel="noreferrer" className="text-sky-300 hover:text-sky-200">{s.name}</a> : s.name}</span>
          ))}
          .{' '}
        </>
      )}
      ECONEX shows the headline and links to the original; articles belong to their publishers.
    </p>
  );
}
