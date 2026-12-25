"""Shared strict JSON object decoding."""
from .policy import require

def strict(pairs):
    result = dict(pairs)
    require(len(result)==len(pairs),"duplicate_key")
    return result

