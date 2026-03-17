import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

const ChatPage = () => {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<{ role: string; content: string }[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showDoc, setShowDoc] = useState(false);
  const [generatedDoc, setGeneratedDoc] = useState<any>(null);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    const newMsg = { role: "user", content: input };
    setMessages((prev) => [...prev, newMsg]);
    const message = input;
    setInput("");
    setIsGenerating(true);

    try {
      const res = await fetch('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });
      const data = await res.json();

      if (data.type === 'chat') {
        setMessages((prev) => [...prev, { role: "assistant", content: data.response }]);
      } else if (data.success) {
        setGeneratedDoc(data);
        setShowDoc(true);
      } else {
        setMessages((prev) => [...prev, { role: "assistant", content: data.error || 'An error occurred' }]);
      }
    } catch (error: any) {
      setMessages((prev) => [...prev, { role: "assistant", content: 'Error: ' + error.message }]);
    } finally {
      setIsGenerating(false);
    }
  };

  const downloadFile = (type: "pdf" | "docx") => {
    if (!generatedDoc?.files?.[type]) return;
    const fileData = generatedDoc.files[type];
    const link = document.createElement('a');
    link.href = `data:${fileData.mimeType};base64,${fileData.data}`;
    link.download = fileData.filename;
    link.click();
  };

  return (
    <main className="h-svh flex flex-col items-center overflow-hidden">
      <AnimatePresence mode="wait">
        {!showDoc ? (
          <motion.div
            key="chat"
            exit={{ opacity: 0, y: -20 }}
            className="flex flex-col w-full max-w-3xl h-full pt-10 px-4"
          >
            <div className="flex-1 overflow-y-auto space-y-6 pb-32 scrollbar-hide">
              {messages.length === 0 && (
                <div className="flex items-center justify-center h-full">
                  <p className="text-muted-foreground text-lg">Ask me to generate a document...</p>
                </div>
              )}
              {messages.map((m, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[80%] p-4 rounded-2xl ${
                      m.role === "user"
                        ? "bg-card border border-border text-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    {m.content}
                  </div>
                </motion.div>
              ))}
              {isGenerating && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="text-muted-foreground animate-pulse"
                >
                  BHASHABONDHU is thinking...
                </motion.div>
              )}
            </div>

            <div className="fixed bottom-10 left-0 right-0 px-4">
              <form onSubmit={handleSend} className="max-w-3xl mx-auto relative">
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask me to generate a document..."
                  className="w-full bg-card border border-border rounded-2xl px-6 py-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring/20 transition-all"
                />
              </form>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="doc"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: [0.2, 0, 0, 1] }}
            className="flex flex-col items-center justify-center h-full w-full p-4"
          >
            <motion.div
              initial={{ filter: "blur(10px)" }}
              animate={{ filter: "blur(0px)" }}
              transition={{ duration: 1.5, delay: 0.5 }}
              className="w-[min(85vw,600px)] aspect-[1/1.414] bg-primary rounded-sm shadow-2xl p-12 text-primary-foreground overflow-hidden"
            >
              <h1 className="text-3xl font-bold mb-8 border-b-2 border-primary-foreground pb-4">
                {generatedDoc?.template?.title || "Official Document"}
              </h1>
              <p className="leading-relaxed text-sm">
                This document was generated by BHASHABONDHU AI. It contains the requested
                structured data and formatted text based on your specific prompt.
              </p>
              {generatedDoc?.pdfError && (
                <p className="text-red-500 mt-4">PDF Error: {generatedDoc.pdfError}</p>
              )}
              <div className="mt-12 space-y-4">
                <div className="h-4 w-3/4 bg-muted rounded" />
                <div className="h-4 w-full bg-muted rounded" />
                <div className="h-4 w-5/6 bg-muted rounded" />
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 2 }}
              className="flex gap-4 mt-8"
            >
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => downloadFile("pdf")}
                className="px-6 py-2.5 bg-card border border-border rounded-lg text-foreground transition-all"
              >
                Download PDF
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => downloadFile("docx")}
                className="px-6 py-2.5 bg-primary text-primary-foreground font-medium rounded-lg transition-all"
              >
                Download DOCX
              </motion.button>
            </motion.div>

            <motion.button
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 2.2 }}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => { setShowDoc(false); setGeneratedDoc(null); }}
              className="mt-4 px-6 py-2.5 bg-muted text-muted-foreground rounded-lg transition-all"
            >
              Back to Chat
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
};

export default ChatPage;
