/** Grey shapes in the form of the chat list and of the messages, shown until the real ones arrive. */
const wait = (i: number) => ({ animationDelay: `${i * 90}ms` });

export function ListLoading({ rows = 9 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading the chats">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-gray-50 px-4 py-3" style={{ opacity: Math.max(0.25, 1 - i * 0.09) }}>
          <div className="ac-skeleton h-12 w-12 shrink-0 !rounded-full" style={wait(i)} />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex justify-between"><div className="ac-skeleton h-3.5" style={{ width: `${34 + ((i * 17) % 24)}%`, ...wait(i) }} /><div className="ac-skeleton h-2.5 w-10" style={wait(i)} /></div>
            <div className="ac-skeleton h-3" style={{ width: `${55 + ((i * 23) % 35)}%`, ...wait(i) }} />
          </div>
        </div>
      ))}
    </div>
  );
}

const BUBBLES = [["in", 46, 40], ["in", 30, 28], ["out", 52, 58], ["in", 40, 28], ["out", 34, 28], ["out", 48, 76], ["in", 56, 40]] as const;

export function MessagesLoading() {
  return (
    <div role="status" aria-label="Loading the messages" className="flex h-full flex-col justify-end gap-2.5 pb-1">
      {BUBBLES.map(([side, width, height], i) => (
        <div key={i} className={`rounded-2xl p-2 shadow-sm ${side === "out" ? "self-end rounded-br-sm bg-[#D9FDD3]" : "self-start rounded-bl-sm bg-white"}`} style={{ width: `${width}%`, maxWidth: 420 }}>
          <div className="ac-skeleton opacity-70" style={{ height, ...wait(i) }} />
        </div>
      ))}
    </div>
  );
}
