def test_health_and_config(client):
    # Health endpoint
    res_health = client.get("/api/v1/health")
    assert res_health.status_code == 200
    data_health = res_health.json()
    assert data_health["status"] in ("healthy", "degraded")
    assert data_health["database"] == "connected"

    # Config endpoint
    res_cfg = client.get("/api/v1/config")
    assert res_cfg.status_code == 200
    data_cfg = res_cfg.json()
    assert len(data_cfg["languages"]) > 20
    assert len(data_cfg["models"]) >= 3
    assert any(m["id"] == "tiny" for m in data_cfg["models"])

    # Languages endpoint
    res_langs = client.get("/api/v1/config/languages")
    assert res_langs.status_code == 200
    assert isinstance(res_langs.json(), list)

    # Models endpoint
    res_mods = client.get("/api/v1/config/models")
    assert res_mods.status_code == 200
    assert isinstance(res_mods.json(), list)
