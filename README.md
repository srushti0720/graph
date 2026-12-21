View demo at: https://graph-six-ruddy.vercel.app/
Configure Ollama to use: 

# graph

graph native infinite canvas for LLM workflows as Dynamic Directed Acyclic Graphs + buildable context & relationships

## run with: 

```bash
npm install && npm run dev
```

## run demo (replay)

```bash
npm run demo
```

### configured to Ollama

setup: 

```bash
ollama pull llama3.2
OLLAMA_ORIGINS="http://localhost:3000" ollama serve
```

## Tests

```bash
npm run typecheck && npm run lint
npm test
npm run test:e2e
```

Both suites pin the hardcoded provider and never depend on a model being
reachable. 
