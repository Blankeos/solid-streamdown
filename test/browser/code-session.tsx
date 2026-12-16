import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { Streamdown } from "../../src/streamdown";
import "../../styles.css";

export function mountCodeSession() {
  const root = document.createElement("main");
  document.body.replaceChildren(root);
  return render(() => {
    const [text, setText] = createSignal("```js\nconst first = 1;\n```");
    return (
      <>
        <button onClick={() => setText("```js\nconst second = 2;\n```")}>
          Replace
        </button>
        <Streamdown
          class="code-session"
          children={text()}
          isAnimating
          animated={{ duration: 450, easing: "linear" }}
        />
      </>
    );
  }, root);
}
