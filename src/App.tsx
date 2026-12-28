import { useState } from 'react';
import { Play } from 'lucide-react';
import Wizard from './components/Wizard';
import GuideModal from './components/GuideModal';
import { Toaster } from 'react-hot-toast';

function App() {
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  return (
    <div className="min-h-[100dvh] py-8 sm:py-12">
      <Toaster position="top-center" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <header className="text-center mb-8 sm:mb-10">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight break-keep [text-wrap:balance]">
            바둑 창체 수업 시간표 생성기
          </h1>
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => setIsGuideOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-slate-800 border border-slate-300 shadow-sm hover:bg-slate-50 hover:border-slate-400 hover:text-slate-900 active:scale-[0.98] transition-all duration-150 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2"
            >
              <span
                className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary text-white shrink-0"
                aria-hidden="true"
              >
                <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
              </span>
              사용법 가이드 영상 보기
            </button>
          </div>
        </header>

        <main>
          <Wizard />
        </main>

        <footer className="mt-12 sm:mt-16 text-center text-slate-500 text-sm">
          <p>&copy; (재)한국기원 All rights reserved.</p>
        </footer>
      </div>

      <GuideModal isOpen={isGuideOpen} onClose={() => setIsGuideOpen(false)} />
    </div>
  );
}

export default App;
