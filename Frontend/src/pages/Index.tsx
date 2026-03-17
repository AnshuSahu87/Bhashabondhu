import { TypewriterEffectSmooth } from "@/components/TypewriterEffect";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";

const LandingPage = () => {
  const navigate = useNavigate();
  const words = [{ text: "BHASHABONDHU" }];

  return (
    <main className="flex flex-col items-center justify-center min-h-svh px-4">
      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.2 }}
        className="text-muted-foreground text-sm tracking-[0.2em] uppercase mb-4"
      >
        AI-powered document generation
      </motion.p>

      <TypewriterEffectSmooth words={words} />

      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.8 }}
        className="text-muted-foreground text-lg md:text-xl mb-10 text-center max-w-[20ch]"
      >
        From prompt to document in seconds.
      </motion.p>

      <motion.button
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 1.2 }}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        onClick={() => navigate("/auth")}
        className="px-8 py-3 rounded-xl bg-primary text-primary-foreground font-medium transition-all duration-200"
      >
        Get Started
      </motion.button>
    </main>
  );
};

export default LandingPage;
