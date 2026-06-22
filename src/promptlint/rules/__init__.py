"""Rule package. Importing this registers all built-in rules."""

from .base import Rule, all_rules, register, rule_catalog
from . import builtin  # noqa: F401  (import for registration side effects)

__all__ = ["Rule", "all_rules", "register", "rule_catalog"]
