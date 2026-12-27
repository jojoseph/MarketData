---
name: cerebras
description: Use this when writing code that calls an LLM. Covers LiteLLM via OpenRouter with Cerebras as the inference provider, including Structured Outputs.
---

# Calling an LLM via Cerebras

Calls go through LiteLLM to OpenRouter, using the `openrouter/openai/gpt-oss-120b` model with Cerebras as the inference provider.

## Setup

From the `backend/` directory:

```bash
uv add litellm pydantic
```

`OPENROUTER_API_KEY` must be set in the environment. It is stored in `.env` in the project root. Never hardcode or log it.

## Constants

```python
from litellm import acompletion

MODEL = "openrouter/openai/gpt-oss-120b"
EXTRA_BODY = {"provider": {"order": ["cerebras"]}}
```

`order` prefers Cerebras but lets OpenRouter fall back to another provider if it is unavailable.

## Text response

```python
response = await acompletion(
    model=MODEL,
    messages=messages,
    reasoning_effort="low",
    extra_body=EXTRA_BODY,
)
text = response.choices[0].message.content
```

## Structured Outputs

Pass a Pydantic model as `response_format`, then validate the returned JSON:

```python
from pydantic import BaseModel


class Reply(BaseModel):
    message: str


response = await acompletion(
    model=MODEL,
    messages=messages,
    response_format=Reply,
    reasoning_effort="low",
    extra_body=EXTRA_BODY,
)
reply = Reply.model_validate_json(response.choices[0].message.content)
```

Handle both API errors and Pydantic's `ValidationError`, since a response can still be malformed.

Use `acompletion` in FastAPI routes: the synchronous `completion` blocks the event loop and would stall price streaming.
