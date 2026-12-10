"""
Personalized Job Search & Curated Board Directory Service for Vitralume.

Analyzes candidate resume signals to:
1. Identify primary and secondary target job titles.
2. Extract high-impact search keywords and ATS-preferred skills.
3. Suggest complementary recruiter keywords used in job postings.
4. Generate 1-click deep-search URLs across major curated job boards.
"""

import html
import json
import os
import re
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Dict, List, Optional

import requests as _requests

# Load curated job boards catalog
_DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")
_BOARDS_FILE = os.path.join(_DATA_DIR, "job_boards.json")

# Domain knowledge: Related keyword clustering to recommend terms that recruiters search for
KEYWORD_CLUSTERS = {
    "python": ["FastAPI", "Django", "AsyncIO", "PostgreSQL", "Docker", "PyTest"],
    "fastapi": ["Pydantic", "SQLAlchemy", "Uvicorn", "PostgreSQL", "Docker", "REST API"],
    "react": ["TypeScript", "Next.js", "Tailwind CSS", "Redux", "Vite", "REST API"],
    "typescript": ["React", "Node.js", "Next.js", "Express", "GraphQL", "Jest"],
    "machine learning": ["PyTorch", "TensorFlow", "Hugging Face", "RAG", "LLM", "CUDA"],
    "llm": ["RAG", "LangChain", "LangGraph", "Vector DB", "Prompt Engineering", "Fine-Tuning"],
    "rag": ["Vector Search", "ChromaDB", "pgvector", "Embeddings", "LangChain", "LLM"],
    "devops": ["Docker", "Kubernetes", "Terraform", "CI/CD", "AWS", "GitHub Actions"],
    "cloud": ["AWS", "GCP", "Azure", "Terraform", "Serverless", "Docker"],
    "data engineer": ["Apache Spark", "Airflow", "Kafka", "SQL", "Snowflake", "dbt"],
    "backend": ["PostgreSQL", "Redis", "Microservices", "Docker", "REST API", "System Design"],
    "frontend": ["React", "TypeScript", "Tailwind CSS", "CSS3", "Responsive Design", "Next.js"],
}


def load_job_boards() -> List[Dict[str, Any]]:
    """Loads curated job boards configuration from disk."""
    if not os.path.isfile(_BOARDS_FILE):
        return []
    try:
        with open(_BOARDS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return []


def extract_search_profile_from_resume(
    resume_text: str,
    parsed_profile: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Extracts target roles, primary tech stack, and complementary search keywords
    from candidate's resume and structured profile.
    """
    profile = parsed_profile or {}
    detected_titles: List[str] = []
    detected_skills: List[str] = []

    # 1. Extract titles from structured experience
    experiences = profile.get("experience", [])
    if isinstance(experiences, list):
        for exp in experiences:
            if isinstance(exp, dict):
                role = exp.get("role") or exp.get("title")
                if role and isinstance(role, str) and len(role.strip()) > 3:
                    clean_role = re.sub(r"\(.*?\)", "", role).strip()
                    if clean_role and clean_role not in detected_titles:
                        detected_titles.append(clean_role)

    # 2. Extract explicitly listed skills
    skills_field = profile.get("skills", [])
    if isinstance(skills_field, list):
        for s in skills_field:
            if isinstance(s, str) and s.strip() and s.strip() not in detected_skills:
                detected_skills.append(s.strip())
    elif isinstance(skills_field, dict):
        for sub_list in skills_field.values():
            if isinstance(sub_list, list):
                for s in sub_list:
                    if isinstance(s, str) and s.strip() and s.strip() not in detected_skills:
                        detected_skills.append(s.strip())

    # 3. Fallback extraction from raw resume text
    combined_text = (resume_text or "") + " " + json.dumps(profile)
    lower_text = combined_text.lower()

    common_tech = [
        "python", "react", "typescript", "javascript", "fastapi", "django", "node.js",
        "sql", "postgres", "supabase", "docker", "kubernetes", "aws", "gcp", "azure",
        "langchain", "langgraph", "rag", "kafka", "redis", "graphql", "pytorch",
        "go", "rust", "c++", "java", "next.js", "tailwind"
    ]

    for tech in common_tech:
        if re.search(rf"\b{re.escape(tech)}\b", lower_text):
            title_case = tech.upper() if tech in ["sql", "aws", "gcp", "rag", "api"] else tech.title()
            if title_case not in detected_skills:
                detected_skills.append(title_case)

    # If no title detected, infer from skills
    if not detected_titles:
        if any(s.lower() in ["react", "frontend", "next.js"] for s in detected_skills):
            detected_titles.append("Frontend Developer")
        if any(s.lower() in ["fastapi", "django", "backend", "postgres"] for s in detected_skills):
            detected_titles.append("Backend Engineer")
        if any(s.lower() in ["pytorch", "machine learning", "rag", "llm"] for s in detected_skills):
            detected_titles.append("AI / ML Engineer")
        if not detected_titles:
            detected_titles.append("Software Engineer")

    primary_title = detected_titles[0]
    secondary_titles = detected_titles[1:4]

    # 4. Find complementary recruiter keyword recommendations
    recommended_keywords: List[str] = []
    for skill in detected_skills[:8]:
        s_lower = skill.lower()
        if s_lower in KEYWORD_CLUSTERS:
            for related in KEYWORD_CLUSTERS[s_lower]:
                if related not in detected_skills and related not in recommended_keywords:
                    recommended_keywords.append(related)

    # 5. Formulate standard search terms & boolean query string
    top_skills_str = " ".join(detected_skills[:3])
    standard_search_query = f"{primary_title} {top_skills_str}".strip()

    # Boolean recruiter string
    or_skills = " OR ".join([f'"{s}"' for s in detected_skills[:4]]) if detected_skills else '"Python"'
    boolean_query = f'("{primary_title}") AND ({or_skills})'

    return {
        "primary_title": primary_title,
        "secondary_titles": secondary_titles,
        "detected_skills": detected_skills[:12],
        "recommended_keywords": recommended_keywords[:8],
        "standard_query": standard_search_query,
        "boolean_query": boolean_query,
    }


def generate_board_links(
    boards: List[Dict[str, Any]],
    query: str,
    location: str = "remote",
) -> List[Dict[str, Any]]:
    """
    Generates tailored 1-click search deep links for each curated job board.
    """
    clean_query = (query or "").strip()
    encoded_query = urllib.parse.quote_plus(clean_query)
    encoded_location = urllib.parse.quote_plus(location or "remote")

    # Slug for RemoteOK (e.g., 'python-remote' or 'software-engineer')
    slug_query = re.sub(r"[^a-zA-Z0-9]+", "-", clean_query.lower()).strip("-")
    if not slug_query:
        slug_query = "developer"

    results = []
    for b in boards:
        template = b.get("search_url_template", "")
        url = template.replace("{keywords}", encoded_query)
        url = url.replace("{location}", encoded_location)

        if b.get("id") == "remoteok":
            url = f"https://remoteok.com/remote-{slug_query}-jobs"

        results.append({
            "id": b.get("id"),
            "name": b.get("name"),
            "category": b.get("category", "general"),
            "badge": b.get("badge", ""),
            "description": b.get("description", ""),
            "tips": b.get("tips", ""),
            "search_url": url,
            "query_used": clean_query,
        })

    return results


def get_personalized_job_recommendations(
    resume_text: str,
    parsed_profile: Optional[Dict[str, Any]] = None,
    custom_location: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Complete recommendation pipeline:
    Extracts search profile, gathers job boards, and generates customized search links.
    """
    boards = load_job_boards()
    profile_data = extract_search_profile_from_resume(resume_text, parsed_profile)

    location = custom_location or "remote"
    primary_query = profile_data["standard_query"]
    board_links = generate_board_links(boards, query=primary_query, location=location)

    return {
        "profile": profile_data,
        "location": location,
        "board_links": board_links,
        "total_boards": len(board_links),
    }


# ── Live Multi-Board Job Aggregation & Profile Matching ──────────────────────

_SEARCH_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)


def _strip_html(raw: str) -> str:
    text = html.unescape(re.sub(r"<[^>]+>", " ", raw or ""))
    return re.sub(r"\s+", " ", text).strip()


def _fetch_remotive(query: str) -> List[Dict[str, Any]]:
    r = _requests.get(
        "https://remotive.com/api/remote-jobs",
        params={"search": query, "limit": 25},
        headers={"User-Agent": _SEARCH_UA},
        timeout=8,
    )
    r.raise_for_status()
    out: List[Dict[str, Any]] = []
    for j in (r.json().get("jobs") or [])[:25]:
        desc = _strip_html(j.get("description", ""))
        out.append({
            "id": f"remotive-{j.get('id')}",
            "title": (j.get("title") or "").strip(),
            "company": (j.get("company_name") or "").strip(),
            "location": (j.get("candidate_required_location") or "Remote").strip(),
            "source": "Remotive",
            "url": (j.get("url") or "").strip(),
            "posted_at": (j.get("publication_date") or "")[:10],
            "salary": (j.get("salary") or "").strip(),
            "tags": [str(t) for t in (j.get("tags") or [])[:8]],
            "description": desc[:6000],
            "snippet": desc[:220] + ("…" if len(desc) > 220 else ""),
        })
    return out


def _fetch_arbeitnow(_query: str) -> List[Dict[str, Any]]:
    r = _requests.get(
        "https://www.arbeitnow.com/api/job-board-api",
        headers={"User-Agent": _SEARCH_UA},
        timeout=8,
    )
    r.raise_for_status()
    out: List[Dict[str, Any]] = []
    for j in (r.json().get("data") or [])[:60]:
        desc = _strip_html(j.get("description", ""))
        loc = (j.get("location") or "").strip() or ("Remote" if j.get("remote") else "Europe")
        if j.get("remote") and "remote" not in loc.lower():
            loc = f"{loc} · Remote"
        out.append({
            "id": f"arbeitnow-{j.get('slug')}",
            "title": (j.get("title") or "").strip(),
            "company": (j.get("company_name") or "").strip(),
            "location": loc,
            "source": "Arbeitnow",
            "url": (j.get("url") or "").strip(),
            "posted_at": "",
            "salary": "",
            "tags": [str(t) for t in (j.get("tags") or [])[:8]],
            "description": desc[:6000],
            "snippet": desc[:220] + ("…" if len(desc) > 220 else ""),
        })
    return out


def _fetch_remoteok(_query: str) -> List[Dict[str, Any]]:
    r = _requests.get(
        "https://remoteok.com/api",
        headers={"User-Agent": _SEARCH_UA},
        timeout=8,
    )
    r.raise_for_status()
    data = r.json()
    items = data[1:] if isinstance(data, list) and len(data) > 1 else []
    out: List[Dict[str, Any]] = []
    for j in items[:50]:
        if not isinstance(j, dict) or not j.get("position"):
            continue
        desc = _strip_html(j.get("description", ""))
        sal_min, sal_max = j.get("salary_min"), j.get("salary_max")
        salary = f"${sal_min:,}–${sal_max:,}" if sal_min and sal_max else ""
        out.append({
            "id": f"remoteok-{j.get('id')}",
            "title": (j.get("position") or "").strip(),
            "company": (j.get("company") or "").strip(),
            "location": (j.get("location") or "Remote").strip(),
            "source": "RemoteOK",
            "url": (j.get("url") or "").strip(),
            "posted_at": (j.get("date") or "")[:10],
            "salary": salary,
            "tags": [str(t) for t in (j.get("tags") or [])[:8]],
            "description": desc[:6000],
            "snippet": desc[:220] + ("…" if len(desc) > 220 else ""),
        })
    return out


def _fetch_jobicy(query: str) -> List[Dict[str, Any]]:
    tag = re.sub(r"[^a-zA-Z0-9]+", " ", query).strip().split(" ")[0] if query.strip() else ""
    params: Dict[str, Any] = {"count": 25}
    if tag:
        params["tag"] = tag
    r = _requests.get(
        "https://jobicy.com/api/v2/remote-jobs",
        params=params,
        headers={"User-Agent": _SEARCH_UA},
        timeout=8,
    )
    r.raise_for_status()
    out: List[Dict[str, Any]] = []
    for j in (r.json().get("jobs") or [])[:25]:
        desc = _strip_html(j.get("jobDescription") or j.get("jobExcerpt") or "")
        out.append({
            "id": f"jobicy-{j.get('id')}",
            "title": html.unescape(j.get("jobTitle") or "").strip(),
            "company": html.unescape(j.get("companyName") or "").strip(),
            "location": (j.get("jobGeo") or "Remote").strip(),
            "source": "Jobicy",
            "url": (j.get("url") or "").strip(),
            "posted_at": (j.get("pubDate") or "")[:10],
            "salary": "",
            "tags": [str(j.get("jobIndustry") or ""), str(j.get("jobLevel") or "")],
            "description": desc[:6000],
            "snippet": desc[:220] + ("…" if len(desc) > 220 else ""),
        })
    return out


def _score_job_against_profile(
    job: Dict[str, Any],
    query_tokens: List[str],
    location_tokens: List[str],
    skills: List[str],
    primary_title: str,
) -> Optional[Dict[str, Any]]:
    haystack = " ".join([
        job.get("title", ""),
        job.get("company", ""),
        job.get("location", ""),
        " ".join(job.get("tags") or []),
        job.get("description", "")[:2000],
    ]).lower()
    title_lower = job.get("title", "").lower()

    # Relevance filter: if user gave a query, require at least one query token
    # (or 1+ profile skill if query is very broad) to match.
    q_hits = sum(1 for tok in query_tokens if tok in haystack)
    if query_tokens and q_hits == 0:
        return None

    matched_skills = [s for s in skills if re.search(rf"\b{re.escape(s.lower())}\b", haystack)]
    title_words = [w for w in re.split(r"\W+", primary_title.lower()) if len(w) > 2]
    title_hits = sum(1 for w in title_words if w in title_lower)

    score = 35
    if query_tokens:
        score += min(30, round(30 * (q_hits / len(query_tokens))))
    if skills:
        score += min(25, round(25 * (len(matched_skills) / min(len(skills), 6))))
    if title_hits > 0:
        score += min(8, title_hits * 4)
    if location_tokens and any(lt in job.get("location", "").lower() for lt in location_tokens):
        score += 5

    scored = dict(job)
    scored["match_score"] = max(25, min(98, score))
    scored["matched_skills"] = matched_skills[:8]
    return scored


def live_search_jobs(
    query: str,
    resume_text: str = "",
    parsed_profile: Optional[Dict[str, Any]] = None,
    location: str = "",
    limit: int = 15,
) -> Dict[str, Any]:
    """
    Search multiple public job boards concurrently, score each posting against
    the user's resume/profile, and return the top matched listings.
    """
    profile_data = extract_search_profile_from_resume(resume_text, parsed_profile)
    effective_query = (query or "").strip() or profile_data.get("primary_title") or "software engineer"
    query_tokens = [t.lower() for t in re.split(r"[\s,/+]+", effective_query) if len(t) >= 2]
    location_tokens = [t.lower() for t in re.split(r"[\s,/+]+", location or "") if len(t) >= 2]
    skills = profile_data.get("detected_skills") or []
    primary_title = profile_data.get("primary_title") or ""

    fetchers = {
        "Remotive": lambda: _fetch_remotive(effective_query),
        "Arbeitnow": lambda: _fetch_arbeitnow(effective_query),
        "RemoteOK": lambda: _fetch_remoteok(effective_query),
        "Jobicy": lambda: _fetch_jobicy(effective_query),
    }

    raw_jobs: List[Dict[str, Any]] = []
    sources_ok: List[str] = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        future_map = {pool.submit(fn): name for name, fn in fetchers.items()}
        for fut in as_completed(future_map):
            name = future_map[fut]
            try:
                items = fut.result()
                if items:
                    sources_ok.append(name)
                    raw_jobs.extend(items)
            except Exception as exc:
                print(f"[live_search] {name} failed: {exc}")

    seen: set[tuple[str, str]] = set()
    matched: List[Dict[str, Any]] = []
    for j in raw_jobs:
        if not j.get("title") or not j.get("url"):
            continue
        dedup_key = (j.get("company", "").lower(), j.get("title", "").lower())
        if dedup_key in seen:
            continue
        seen.add(dedup_key)
        scored = _score_job_against_profile(j, query_tokens, location_tokens, skills, primary_title)
        if scored:
            matched.append(scored)

    matched.sort(key=lambda x: (x["match_score"], x.get("posted_at", "")), reverse=True)
    capped_limit = max(1, min(int(limit or 15), 25))
    return {
        "query": effective_query,
        "location": location or "Any / Remote",
        "sources_queried": list(fetchers.keys()),
        "sources_succeeded": sorted(sources_ok),
        "total_found": len(matched),
        "jobs": matched[:capped_limit],
    }
