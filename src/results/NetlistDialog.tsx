import { useEffect, useState } from 'react';

export function NetlistDialog({ text, fileName, onClose }: { text: string; fileName: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="modal-backdrop" onPointerDown={onClose}>
      <div className="modal" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label="SPICE netlist">
        <header>
          <strong>SPICE netlist</strong>
          <span className="muted small">This is exactly what is sent to ngspice. It also runs in LTspice or desktop ngspice.</span>
          <span className="spacer" />
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button onClick={download}>Download .cir</button>
          <button onClick={onClose}>✕</button>
        </header>
        <pre>{text}</pre>
      </div>
    </div>
  );
}
