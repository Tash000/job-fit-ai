"""Tests for live multi-board job search aggregation and profile scoring."""

from services import job_search


def test_live_search_aggregates_and_ranks(monkeypatch):
    monkeypatch.setattr(
        job_search,
        "_fetch_remotive",
        lambda q: [
            {
                "id": "r1",
                "title": "Robotics AI Engineer",
                "company": "BotLab",
                "location": "Germany",
                "source": "Remotive",
                "url": "https://example.com/job/1",
                "posted_at": "2026-12-09",
                "salary": "",
                "tags": ["Python", "ROS"],
                "description": "Build Python and FastAPI robotics systems.",
                "snippet": "Build Python and FastAPI robotics systems.",
            }
        ],
    )
    monkeypatch.setattr(job_search, "_fetch_arbeitnow", lambda q: [])
    monkeypatch.setattr(job_search, "_fetch_remoteok", lambda q: [])
    monkeypatch.setattr(job_search, "_fetch_jobicy", lambda q: [])

    res = job_search.live_search_jobs(
        query="Robotics Python",
        resume_text="Robotics Engineer skilled in Python, FastAPI, Docker.",
        location="Germany",
        limit=10,
    )
    assert res["total_found"] == 1
    assert res["sources_succeeded"] == ["Remotive"]
    assert res["jobs"][0]["url"] == "https://example.com/job/1"
    assert res["jobs"][0]["match_score"] >= 60
