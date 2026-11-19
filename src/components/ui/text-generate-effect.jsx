import { useEffect } from "react";
import { motion, stagger, useAnimate, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

// Aceternity UI — Text Generate Effect (adapted: reduced-motion aware, caller controls type styles)
export const TextGenerateEffect = ({
  words,
  className,
  as: Tag = "div",
  filter = true,
  duration = 0.5,
  ...props
}) => {
  const [scope, animate] = useAnimate();
  const reduceMotion = useReducedMotion();
  const wordsArray = words.split(" ");

  useEffect(() => {
    animate(
      "span",
      { opacity: 1, filter: filter ? "blur(0px)" : "none" },
      { duration: reduceMotion ? 0 : duration, delay: reduceMotion ? 0 : stagger(0.08) }
    );
  }, [words, reduceMotion]);

  return (
    <Tag className={cn(className)} {...props}>
      <span ref={scope}>
        {wordsArray.map((word, idx) => (
          <motion.span
            key={word + idx}
            className="opacity-0"
            style={{ filter: filter && !reduceMotion ? "blur(8px)" : "none" }}
          >
            {word}{" "}
          </motion.span>
        ))}
      </span>
    </Tag>
  );
};
