import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'अप्रत्याशित त्रुटि हुई।',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('App ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'डेटा लोड या सेव करते समय समस्या आई। कृपया पुनः प्रयास करें।';
      if (this.state.message.includes('Missing or insufficient permissions')) {
        friendly = 'आपको इस कार्य की अनुमति नहीं है या आपका सत्र समाप्त हो गया है।';
      } else if (this.state.message.includes('Quota exceeded')) {
        friendly = 'आज की मुफ़्त डेटाबेस सीमा पूरी हो गई है। कृपया कल पुनः प्रयास करें।';
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center shadow-lg">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/10 text-red-600 dark:text-red-400">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              कुछ गड़बड़ हो गई
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#f26a1b] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 transition"
            >
              <RefreshCw className="h-4 w-4" />
              ऐप रीलोड करें
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
