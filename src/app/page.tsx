import { preload } from 'react-dom';
import Backdrop from '@/components/Backdrop';
import Certificates from '@/components/Certificates';
import Contact from '@/components/Contact';
import Attack from '@/components/demos/Attack';
import Pad from '@/components/demos/Pad';
import Request from '@/components/demos/Request';
import Header from '@/components/Header';
import Rise from '@/components/Rise';
import Scene from '@/components/Scene';
import { focus, more, projects, skills } from '@/lib/content';

const demos = { security: Attack, cloud: Request, ai: Pad };

/** Says what a visitor can do here. Without motion the board does not react, so it says nothing. */
function Note({ mouse, touch }: { mouse: string; touch: string }) {
  return (
    <p className="hint motion-reduce:hidden short:hidden">
      <span className="touch:hidden">{mouse}</span>
      <span className="hidden touch:inline">{touch}</span>
    </p>
  );
}

export default function Home() {
  preload('/board/board.bin', { as: 'fetch', crossOrigin: 'anonymous' });

  return (
    <>
      <Backdrop />
      <Header />
      <main>
        <Scene id="home" shot="home" hold={35} first className="flex-col justify-end gap-8 pb-10 wide:flex-row wide:items-end wide:justify-between wide:pb-14 short:gap-5 short:pb-6">
          <div>
            <h1 className="sr-only">Emre Eren</h1>
            <p className="display max-w-[23ch] text-balance text-[clamp(1.25rem,6.2vw,1.5rem)] font-medium wide:text-[clamp(1.5rem,2.3vw,2.5rem)] leading-[1.14] tracking-[-0.025em] short:max-w-[19ch] short:text-[clamp(1rem,5.3svh,1.25rem)]">
              Computer Science student in Berlin, focused on cybersecurity, cloud and AI.
            </p>
            <Note mouse="Move the light with your cursor. Click to send a pulse." touch="Tap the board to send a pulse." />
          </div>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-1 short:gap-x-4">
            <a href="#projects" className="btn">
              See my projects
            </a>
            <a href="#contact" className="link">
              Contact me
            </a>
          </div>
        </Scene>

        <Scene id="education" shot="education" hold={70} className="items-end pb-10 wide:items-center wide:pb-0 short:pb-4">
          <div className="w-full max-w-[34rem] wide:w-[39%] short:w-[47%]">
            <h2 className="title">Education</h2>
            <p className="display mt-[min(1.75rem,3svh)] text-2xl font-medium leading-tight wide:text-[clamp(1.5rem,2.1vw,2.25rem)] short:mt-3 short:text-xl">Computer Science</p>
            <p className="mt-3 text-balance text-[clamp(1rem,4.6vw,1.125rem)] leading-relaxed wide:text-xl wide:leading-relaxed short:mt-2 short:text-[clamp(0.8125rem,4.2svh,1rem)]">
              Berlin School of Business and Innovation (BSBI)
              <span className="block text-muted">Third year</span>
            </p>
          </div>
        </Scene>

        {focus.map(({ shot, side, title, text, note }) => {
          const Demo = demos[shot];
          return (
            <Scene key={shot} id={shot} shot={shot} hold={70} gap={shot === 'cloud' ? 60 : 0} className={`items-end pb-8 wide:items-center wide:pb-0 short:items-end short:pb-4 ${side === 'right' ? 'wide:justify-end' : ''}`}>
              <div className="w-full max-w-[34rem] wide:w-[39%] short:w-[47%]">
                <h2 className="title">{title}</h2>
                <p className="mt-[min(1.25rem,2.4svh)] text-pretty text-[clamp(1rem,4.6vw,1.125rem)] leading-relaxed wide:text-xl wide:leading-relaxed short:mt-2 short:text-[clamp(0.8125rem,4.2svh,1rem)] short:leading-snug">{text}</p>
                <Demo />
                <p className="mt-4 text-balance text-muted wide:text-[clamp(1rem,2.2svh,1.125rem)] short:hidden">{note}</p>
              </div>
            </Scene>
          );
        })}

        {projects.map(({ shot, side, title, text, tech, image, alt, link, action }, i) => (
          <Scene key={shot} id={i ? undefined : 'projects'} shot={shot} gap={i ? 0 : 70} className={`flex-col pb-10 wide:flex-row wide:items-center wide:pb-0 short:items-end short:pb-5 ${side === 'right' ? 'wide:justify-end' : ''}`}>
            {!i && <h2 className="sr-only">Projects</h2>}
            <a href={link} target="_blank" rel="noopener noreferrer" tabIndex={-1} aria-hidden className={`screen ${side === 'right' ? 'wide:left-[31%]' : 'wide:left-[69%]'}`}>
              <img src={image} alt={alt} width={1280} height={720} loading="lazy" />
            </a>
            <div className="w-full max-w-[30rem] wide:w-[34%]">
              <h3 className="title">{title}</h3>
              <p className="mt-[min(1.25rem,2.4svh)] text-pretty text-[clamp(1rem,4.6vw,1.125rem)] leading-relaxed short:mt-3 short:text-base">{text}</p>
              <ul className="mt-[min(1.25rem,2.4svh)] flex flex-wrap gap-x-5 gap-y-1 text-muted short:hidden">
                {tech.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
              <a href={link} target="_blank" rel="noopener noreferrer" className="btn mt-[min(2rem,3.6svh)] short:mt-4">
                {action}
                <span className="sr-only">: {title}</span>
              </a>
            </div>
          </Scene>
        ))}

        <Scene shot="more" className="items-center">
          <div className="w-full max-w-[52rem]">
            <h2 className="title">More projects</h2>
            <ul className="mt-[min(2.5rem,4svh)] short:mt-4">
              {more.map(({ title, note, side, link }) => (
                <li key={link}>
                  <a href={link} target="_blank" rel="noopener noreferrer" className="row">
                    <span className="text-xl font-medium short:text-lg">{title}</span>
                    <span className="text-muted">{side}</span>
                    <span className="col-span-2 text-pretty text-muted">{note}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </Scene>

        <Scene id="skills" shot="skills" hold={60} className="flex-col pt-[max(4.5rem,8.5svh)] wide:pt-[11svh] short:pt-16">
          <h2 className="title">Skills</h2>
          <ul className="skills">
            {skills.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </Scene>

        <Scene id="certificates" shot="certificates" hold={160} gap={40} className="items-end pb-10 wide:items-center wide:pb-0 short:pb-4">
          <div className="w-full max-w-[34rem] wide:w-[38%] short:w-[47%]">
            <h2 className="title">Certificates</h2>
            <Certificates />
          </div>
        </Scene>

        <section id="contact" data-shot="contact" className="flex min-h-svh flex-col justify-between pt-28 wide:pt-[17svh]">
          <div className="wrap grid gap-12 wide:grid-cols-[1fr_1.1fr] wide:gap-20">
            <Rise>
              <h2 className="title">Let’s connect</h2>
              <p className="mt-6 max-w-[34ch] text-balance text-lg leading-relaxed wide:text-xl wide:leading-relaxed">Send me a message. I’d love to hear from you.</p>
              <ul className="mt-6 flex gap-8">
                <li>
                  <a href="https://www.linkedin.com/in/emreern7/" target="_blank" rel="noopener noreferrer" className="link">
                    LinkedIn
                  </a>
                </li>
                <li>
                  <a href="https://github.com/e2xcoder" target="_blank" rel="noopener noreferrer" className="link">
                    GitHub
                  </a>
                </li>
              </ul>
            </Rise>
            <Rise delay={0.12}>
              <Contact />
            </Rise>
          </div>
          <footer className="wrap flex items-baseline justify-between gap-6 pb-6 pt-[26svh]">
            <p>© 2026 Emre Eren</p>
            <a href="#home" className="link">
              Back to top
            </a>
          </footer>
        </section>
      </main>
    </>
  );
}
