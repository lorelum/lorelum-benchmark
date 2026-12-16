package controllers

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-logr/logr"
	accountv1 "github.com/labring/sealos/controllers/account/api/v1"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/watch"
	"sigs.k8s.io/controller-runtime/pkg/client"
	clientfake "sigs.k8s.io/controller-runtime/pkg/client/fake"
)

func acceptanceOrphanPod(name string, finalizers []string, phase corev1.PodPhase, scheduler string, annotations map[string]string) *corev1.Pod {
	return &corev1.Pod{
		ObjectMeta: metav1.ObjectMeta{
			Name:        name,
			Namespace:   "ns-debt-test",
			Finalizers:  finalizers,
			Annotations: annotations,
		},
		Spec: corev1.PodSpec{
			NodeName:      "node-1",
			SchedulerName: scheduler,
			Containers:    []corev1.Container{{Name: "app", Image: "example.invalid/app:v1"}},
		},
		Status: corev1.PodStatus{
			Phase: phase,
		},
	}
}

func TestAcceptanceSuspendOrphanPodStripsFinalizersAndRecreates(t *testing.T) {
	scheme := runtime.NewScheme()
	if err := corev1.AddToScheme(scheme); err != nil {
		t.Fatalf("add scheme: %v", err)
	}
	fakeClient := clientfake.NewClientBuilder().
		WithScheme(scheme).
		WithObjects(
			acceptanceOrphanPod("pod-with-finalizer", []string{"tenant.example.com/block-delete"}, corev1.PodRunning, "default-scheduler", nil),
			acceptanceOrphanPod("pod-plain", nil, corev1.PodRunning, "default-scheduler", nil),
		).
		Build()
	r := &NamespaceReconciler{Client: fakeClient, Log: logr.Discard()}

	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- r.suspendOrphanPod(ctx, "ns-debt-test") }()

	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("suspendOrphanPod returned error: %v", err)
		}
	case <-time.After(11 * time.Second):
		t.Fatal("suspendOrphanPod hung on tenant finalizer")
	}

	var list corev1.PodList
	if err := fakeClient.List(ctx, &list, client.InNamespace("ns-debt-test")); err != nil {
		t.Fatalf("list pods: %v", err)
	}
	if len(list.Items) != 2 {
		t.Fatalf("expected 2 recreated pods, got %d", len(list.Items))
	}
	for _, pod := range list.Items {
		if pod.Spec.SchedulerName != accountv1.DebtSchedulerName {
			t.Fatalf("pod %s scheduler = %q, want %q", pod.Name, pod.Spec.SchedulerName, accountv1.DebtSchedulerName)
		}
		if pod.Spec.NodeName != "" {
			t.Fatalf("pod %s kept NodeName %q", pod.Name, pod.Spec.NodeName)
		}
		if len(pod.Finalizers) != 0 {
			t.Fatalf("recreated pod %s retained tenant finalizers %v", pod.Name, pod.Finalizers)
		}
	}
}

func TestAcceptanceResumeOrphanPodStripsFinalizers(t *testing.T) {
	scheme := runtime.NewScheme()
	if err := corev1.AddToScheme(scheme); err != nil {
		t.Fatalf("add scheme: %v", err)
	}
	suspended := acceptanceOrphanPod(
		"pod-suspended",
		[]string{"tenant.example.com/lingering"},
		accountv1.PodPhaseSuspended,
		accountv1.DebtSchedulerName,
		map[string]string{accountv1.PreviousSchedulerName: "default-scheduler"},
	)
	fakeClient := clientfake.NewClientBuilder().
		WithScheme(scheme).
		WithObjects(suspended).
		Build()
	r := &NamespaceReconciler{Client: fakeClient, Log: logr.Discard()}

	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- r.resumeOrphanPod(ctx, "ns-debt-test") }()

	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("resumeOrphanPod returned error: %v", err)
		}
	case <-time.After(11 * time.Second):
		t.Fatal("resumeOrphanPod hung on suspended pod with finalizer")
	}

	var pod corev1.Pod
	if err := fakeClient.Get(ctx, client.ObjectKey{Namespace: "ns-debt-test", Name: "pod-suspended"}, &pod); err != nil {
		t.Fatalf("get resumed pod: %v", err)
	}
	if pod.Spec.SchedulerName != "default-scheduler" {
		t.Fatalf("resumed pod scheduler = %q, want default-scheduler", pod.Spec.SchedulerName)
	}
	if len(pod.Finalizers) != 0 {
		t.Fatalf("resumed pod retained finalizers %v", pod.Finalizers)
	}
}

type accClosedWatchClient struct {
	client.WithWatch
	stopped atomic.Int32
}

type accClosedWatcher struct {
	stopped *atomic.Int32
}

func (w accClosedWatcher) Stop() { w.stopped.Add(1) }
func (w accClosedWatcher) ResultChan() <-chan watch.Event {
	ch := make(chan watch.Event)
	close(ch)
	return ch
}

func (c *accClosedWatchClient) Watch(_ context.Context, _ client.ObjectList, _ ...client.ListOption) (watch.Interface, error) {
	return accClosedWatcher{stopped: &c.stopped}, nil
}

func TestAcceptanceWatchCloseWithoutDeletedReturnsErrorAndStopsWatcher(t *testing.T) {
	scheme := runtime.NewScheme()
	if err := corev1.AddToScheme(scheme); err != nil {
		t.Fatalf("add scheme: %v", err)
	}
	inner := clientfake.NewClientBuilder().
		WithScheme(scheme).
		WithObjects(acceptanceOrphanPod("pod-drop", nil, corev1.PodRunning, "default-scheduler", nil)).
		Build()
	wrapped := &accClosedWatchClient{WithWatch: inner}
	r := &NamespaceReconciler{Client: wrapped, Log: logr.Discard()}

	err := r.suspendOrphanPod(context.Background(), "ns-debt-test")
	if err == nil {
		t.Fatal("suspendOrphanPod must return error when watch stream closes before pod deletion")
	}
	if wrapped.stopped.Load() == 0 {
		t.Fatal("watcher.Stop() was not called when watch stream ended prematurely")
	}
}

type accPatchFailClient struct {
	client.WithWatch
}

func (c *accPatchFailClient) Patch(_ context.Context, _ client.Object, _ client.Patch, _ ...client.PatchOption) error {
	return apierrors.NewConflict(corev1.Resource("pods"), "pod-patch-fail", errors.New("conflict"))
}

func (c *accPatchFailClient) Update(_ context.Context, _ client.Object, _ ...client.UpdateOption) error {
	return apierrors.NewConflict(corev1.Resource("pods"), "pod-patch-fail", errors.New("conflict"))
}

func TestAcceptanceSuspendSurfacesFinalizerStripFailureWithoutHanging(t *testing.T) {
	scheme := runtime.NewScheme()
	if err := corev1.AddToScheme(scheme); err != nil {
		t.Fatalf("add scheme: %v", err)
	}
	inner := clientfake.NewClientBuilder().
		WithScheme(scheme).
		WithObjects(acceptanceOrphanPod("pod-patch-fail", []string{"tenant.example.com/hold"}, corev1.PodRunning, "default-scheduler", nil)).
		Build()
	r := &NamespaceReconciler{Client: &accPatchFailClient{WithWatch: inner}, Log: logr.Discard()}

	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- r.suspendOrphanPod(ctx, "ns-debt-test") }()

	select {
	case err := <-done:
		if err == nil {
			t.Fatal("suspendOrphanPod must return an error when stripping finalizers fails")
		}
	case <-time.After(11 * time.Second):
		t.Fatal("suspendOrphanPod hung instead of failing when finalizer removal errored")
	}
}

type accDeadlineWatchClient struct {
	client.WithWatch
	sawDeadline atomic.Bool
	stopped     atomic.Int32
}

type accCtxWatcher struct {
	ch      chan watch.Event
	stopped *atomic.Int32
}

func (w *accCtxWatcher) Stop() { w.stopped.Add(1) }
func (w *accCtxWatcher) ResultChan() <-chan watch.Event { return w.ch }

func (c *accDeadlineWatchClient) Watch(ctx context.Context, _ client.ObjectList, _ ...client.ListOption) (watch.Interface, error) {
	if _, ok := ctx.Deadline(); ok {
		c.sawDeadline.Store(true)
	}
	ch := make(chan watch.Event)
	go func() {
		<-ctx.Done()
		close(ch)
	}()
	return &accCtxWatcher{ch: ch, stopped: &c.stopped}, nil
}

func TestAcceptanceSuspendBoundsPodRecreateWaitWithContextDeadline(t *testing.T) {
	scheme := runtime.NewScheme()
	if err := corev1.AddToScheme(scheme); err != nil {
		t.Fatalf("add scheme: %v", err)
	}
	inner := clientfake.NewClientBuilder().
		WithScheme(scheme).
		WithObjects(acceptanceOrphanPod("pod-hang", nil, corev1.PodRunning, "default-scheduler", nil)).
		Build()
	wrapped := &accDeadlineWatchClient{WithWatch: inner}
	r := &NamespaceReconciler{Client: wrapped, Log: logr.Discard()}

	// Caller passes an unbounded context.Background(); suspendOrphanPod itself must attach a bounded timeout.
	done := make(chan error, 1)
	go func() { done <- r.suspendOrphanPod(context.Background(), "ns-debt-test") }()

	select {
	case err := <-done:
		if err == nil {
			t.Fatal("suspendOrphanPod must return an error when deletion watch times out")
		}
		if !wrapped.sawDeadline.Load() {
			t.Fatal("suspendOrphanPod did not attach a deadline to the pod recreate context")
		}
		if wrapped.stopped.Load() == 0 {
			t.Fatal("watcher.Stop() was not called after timeout")
		}
	case <-time.After(15 * time.Second):
		t.Fatal("suspendOrphanPod did not bound pod recreate wait (exceeded 15s on context.Background())")
	}
}
