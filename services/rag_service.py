import os
import chromadb
from chromadb.config import Settings
from typing import List, Dict

# ── Lazy-load embedding model ──
_embedder = None

def get_embedder():
    global _embedder
    if _embedder is None:
        from sentence_transformers import SentenceTransformer
        print("Loading embedding model...")
        _embedder = SentenceTransformer("all-MiniLM-L6-v2")
        print("Embedding model loaded.")
    return _embedder

# ── Init ChromaDB (persistent, stored in ./chroma_db folder) ──
chroma_client = chromadb.PersistentClient(
    path="./chroma_db",
    settings=Settings(anonymized_telemetry=False)
)
collection = chroma_client.get_or_create_collection(
    name="kb_documents",
    metadata={"hnsw:space": "cosine"}
)


def chunk_text(text: str, chunk_size: int = 300, overlap: int = 50) -> List[str]:
    """Split text into overlapping chunks for better retrieval."""
    words = text.split()
    chunks = []
    i = 0
    while i < len(words):
        chunk = " ".join(words[i:i + chunk_size])
        chunks.append(chunk)
        i += chunk_size - overlap
    return chunks


def index_document(doc_id: int, title: str, content: str, category: str):
    """Chunk, embed and store a KB document in ChromaDB."""
    # Remove old chunks for this doc first
    delete_document(doc_id)

    chunks = chunk_text(content)
    for i, chunk in enumerate(chunks):
        chunk_id = f"doc_{doc_id}_chunk_{i}"
        full_text = f"{title}\n\n{chunk}"
        embedding = get_embedder().encode(full_text).tolist()
        collection.add(
            ids=[chunk_id],
            embeddings=[embedding],
            documents=[full_text],
            metadatas=[{
                "doc_id": str(doc_id),
                "title": title,
                "category": category,
                "chunk_index": i
            }]
        )


def delete_document(doc_id: int):
    """Remove all chunks of a document from ChromaDB."""
    try:
        existing = collection.get(where={"doc_id": str(doc_id)})
        if existing["ids"]:
            collection.delete(ids=existing["ids"])
    except Exception:
        pass


def semantic_search(query: str, n_results: int = 5) -> List[Dict]:
    """Embed query and retrieve most similar chunks from ChromaDB."""
    try:
        count = collection.count()
        if count == 0:
            return []
        query_embedding = get_embedder().encode(query).tolist()
        results = collection.query(
            query_embeddings=[query_embedding],
            n_results=min(n_results, count),
            include=["documents", "metadatas", "distances"]
        )
        chunks = []
        seen_docs = set()
        for doc, meta, dist in zip(
            results["documents"][0],
            results["metadatas"][0],
            results["distances"][0]
        ):
            # Only include if similarity is reasonable (distance < 0.8)
            if dist < 0.8:
                doc_id = meta["doc_id"]
                chunks.append({
                    "content": doc,
                    "title": meta["title"],
                    "category": meta["category"],
                    "doc_id": doc_id,
                    "similarity": round(1 - dist, 3)
                })
                seen_docs.add(doc_id)
        return chunks
    except Exception as e:
        print(f"Semantic search error: {e}")
        return []


def reindex_all(documents: list):
    """Re-index all documents — useful on startup or after bulk changes."""
    for doc in documents:
        index_document(doc.id, doc.title, doc.content, doc.category)
    print(f"Re-indexed {len(documents)} documents.")