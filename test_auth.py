def test_register_and_login_flow(client):
    # Register User
    reg_payload = {
        "email": "testuser@example.com",
        "full_name": "Test User",
        "password": "Password123!",
        "confirm_password": "Password123!"
    }
    res = client.post("/api/v1/auth/register", json=reg_payload)
    assert res.status_code == 201
    data = res.json()
    assert "access_token" in data
    assert data["user"]["email"] == "testuser@example.com"
    assert data["user"]["full_name"] == "Test User"
    token = data["access_token"]

    # Reject duplicate email registration
    res_dup = client.post("/api/v1/auth/register", json=reg_payload)
    assert res_dup.status_code == 400
    assert "already exists" in res_dup.json()["detail"]

    # Login with valid credentials
    login_payload = {
        "email": "testuser@example.com",
        "password": "Password123!"
    }
    res_login = client.post("/api/v1/auth/login", json=login_payload)
    assert res_login.status_code == 200
    assert "access_token" in res_login.json()

    # Login with wrong password
    res_fail = client.post("/api/v1/auth/login", json={
        "email": "testuser@example.com",
        "password": "WrongPassword!"
    })
    assert res_fail.status_code == 401

    # Verify current user endpoint /me
    res_me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res_me.status_code == 200
    assert res_me.json()["email"] == "testuser@example.com"
