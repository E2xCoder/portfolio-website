'use client';

import { useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';

const links = [
  ['Education', '#education'],
  ['Focus', '#security'],
  ['Projects', '#projects'],
  ['Skills', '#skills'],
  ['Certificates', '#certificates'],
  ['Contact', '#contact'],
];

export default function Header() {
  const menu = useRef<HTMLDialogElement>(null);
  const [past, setPast] = useState(false);
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    const end = document.getElementById('contact')!;
    const onScroll = () => {
      setPast(window.scrollY > window.innerHeight * 0.5); // the opening already shows the name in gold
      setSolid(end.getBoundingClientRect().top < 0); // from here on text scrolls under the header
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className="fixed inset-x-0 top-0 z-40 bg-[linear-gradient(#000_30%,transparent)]">
      <div aria-hidden className={`absolute inset-x-0 top-0 -z-10 h-[160%] bg-[linear-gradient(#000_60%,transparent)] transition-opacity duration-500 ${solid ? '' : 'opacity-0'}`} />
      <div className="wrap flex h-16 items-center justify-between md:h-20 short:h-14">
        <a
          href="#home"
          className={`display py-2 text-lg font-medium transition-opacity duration-500 focus-visible:opacity-100 ${past ? '' : 'pointer-events-none opacity-0'}`}
        >
          Emre Eren
        </a>

        <nav aria-label="Main" className="hidden gap-9 md:flex">
          {links.map(([label, href]) => (
            <a key={href} href={href} className="py-2 transition-colors duration-200 hover:text-gold">
              {label}
            </a>
          ))}
        </nav>

        <button type="button" onClick={() => menu.current?.showModal()} aria-label="Open menu" className="-mr-3 grid h-12 w-12 place-items-center md:hidden">
          <Menu strokeWidth={1.75} />
        </button>
      </div>

      <dialog ref={menu} aria-label="Menu" className="menu">
        <button type="button" onClick={() => menu.current?.close()} aria-label="Close menu" className="absolute right-2 top-2 grid h-12 w-12 place-items-center">
          <X strokeWidth={1.75} />
        </button>
        <nav aria-label="Main" className="wrap grid h-full content-end gap-1 pb-14">
          {links.map(([label, href]) => (
            <a key={href} href={href} onClick={() => menu.current?.close()} className="title py-1">
              {label}
            </a>
          ))}
        </nav>
      </dialog>
    </header>
  );
}
