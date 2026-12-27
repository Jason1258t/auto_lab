"""Use the same comparison for admission and live queue diagnostics."""

from autolab.operations import Candidate, Placement


def rejection(peer, paused, busy, local, model, adapter, ram, vram):
    if not peer.live():
        return "offline"
    if paused:
        return "paused"
    if busy:
        return "busy"
    if local:
        capability = peer.providers.get(model.provider_id)
        if capability is None:
            return "provider"
        if capability.api != adapter:
            return "api"
        if not capability.supports(adapter, model.name):
            return "model"
    if peer.stats.ram_mb < ram:
        return "ram"
    if vram and peer.stats.vram_mb is None:
        return "unknown_vram"
    if (peer.stats.vram_mb or 0) < vram:
        return "vram"
    return "eligible"


def compare(registry, pool, model, adapter, *, keyed):
    provider = model.provider_id
    local = provider in registry.settings.worker_provider_ids and not keyed
    ram = registry.settings.worker_min_ram_mb + ((model.ram_mb or 0) if local else 0)
    vram = (model.vram_mb or 0) if local else 0
    candidates = []
    ranks = []
    for peer in registry.peers.values():
        if peer.pool != pool:
            continue
        reason = rejection(
            peer,
            (pool, peer.id) in registry.paused,
            peer.id in registry.active,
            local,
            model,
            adapter,
            ram,
            vram,
        )
        candidates.append(Candidate(worker_id=peer.id, reason=reason, **peer.stats.model_dump()))
        if reason == "eligible":
            ranks.append(
                (
                    peer.stats.cpu_percent,
                    -(peer.stats.vram_mb or 0) if vram else 0,
                    -peer.stats.ram_mb,
                    peer.last_assigned,
                    peer.id,
                )
            )

    blocker = None
    limit = registry.settings.gateway_limits.get(provider)
    window = registry.windows.get(provider)
    if limit and registry.occupied(provider) >= limit.concurrent:
        blocker = "concurrency"
    elif window and window.delay():
        blocker = "rate_limited" if window.rate_limited else "rpm"
    elif registry.full(pool):
        blocker = "pool_full"
    elif not ranks:
        blocker = "no_match" if candidates else "no_workers"

    criterion = None
    if not blocker:
        ranks.sort()
        criterion = "only"
        if len(ranks) > 1:
            criteria = ("cpu", "vram", "ram", "oldest", "identifier")
            criterion = next(
                key for key, a, b in zip(criteria, ranks[0], ranks[1], strict=True) if a != b
            )
        # Keep the winner and runner-up first, followed by rejected workers.
        order = {rank[-1]: i for i, rank in enumerate(ranks)}
        candidates.sort(key=lambda c: order.get(c.worker_id, len(order)))
    return Placement(
        worker_side=local,
        min_ram_mb=ram,
        min_vram_mb=vram,
        candidates=candidates,
        blocker=blocker,
        criterion=criterion,
    )
