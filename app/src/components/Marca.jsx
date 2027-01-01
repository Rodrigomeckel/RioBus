// Símbolo do RioBus: um trajeto entre dois pontos.
export default function Marca() {
  return (
    <svg className="marca" viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="marca-fundo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff79b0" />
          <stop offset="1" stopColor="#e8356d" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#marca-fundo)" />
      <path d="M11 29c0-9 18-9 18-18" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="11" cy="29" r="4" fill="#fff" />
      <circle cx="29" cy="11" r="4" fill="#e8356d" stroke="#fff" strokeWidth="3" />
    </svg>
  );
}
